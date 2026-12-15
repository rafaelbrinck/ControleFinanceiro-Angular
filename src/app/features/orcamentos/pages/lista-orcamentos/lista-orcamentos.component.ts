import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { OrcamentoService } from '@app/core/services/orcamento.service';
import { NegEstadoComponent } from '@app/features/negocios/components/neg-estado.component';
import { NegPageHeaderComponent } from '@app/features/negocios/components/neg-page-header.component';
import { NegSeletorMesComponent } from '@app/features/negocios/components/neg-seletor-mes.component';
import { NegSheetComponent } from '@app/features/negocios/components/neg-sheet.component';
import { paraInputData } from '@app/features/negocios/utils/negocios-extrato';
import { mesAtual } from '@app/features/negocios/utils/negocios-inicio';
import {
  FORMAS_PAGAMENTO,
  FiltroStatus,
  FormaPagamento,
  STATUS_INFO,
  StatusOrcamento,
  boletoVencido,
  contarPorStatus,
  filtrarOrcamentos,
  podeCancelar,
  problemaAoFinalizar,
  proximoStatus,
  resumoVendasMes,
  statusIgnoraMes,
  totalGanchos,
} from '@app/features/negocios/utils/negocios-vendas';
import { Orcamento } from '@app/shared/models/orcamento';
import { CpfPipe } from '@app/shared/pipes/cpf.pipe';
import { TelefonePipe } from '@app/shared/pipes/telefone.pipe';

/** Lista de orçamentos: acompanha, recebe pagamento, cancela, reenvia e duplica. */
@Component({
  selector: 'app-lista-orcamentos',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, RouterLink, CpfPipe, TelefonePipe, NegPageHeaderComponent, NegSeletorMesComponent, NegEstadoComponent, NegSheetComponent],
  templateUrl: './lista-orcamentos.component.html',
  styleUrl: './lista-orcamentos.component.css',
})
export class ListaOrcamentosComponent implements OnInit {
  private readonly orcamentoService = inject(OrcamentoService);
  private readonly alerta = inject(AlertaService);
  private readonly router = inject(Router);

  private readonly lista = toSignal(this.orcamentoService.orcamento$, { initialValue: [] as Orcamento[] });

  protected readonly STATUS = STATUS_INFO;
  protected readonly FORMAS = FORMAS_PAGAMENTO;
  protected readonly FILTROS: { valor: FiltroStatus; rotulo: string }[] = [
    { valor: 'todos', rotulo: 'Todos' },
    { valor: 'Aberto', rotulo: 'Em aberto' },
    { valor: 'Aguardando Pagamento', rotulo: 'Aguardando' },
    { valor: 'Finalizado', rotulo: 'Pagos' },
    { valor: 'Cancelado', rotulo: 'Cancelados' },
  ];

  protected readonly carregando = signal(true);
  protected readonly mes = signal(mesAtual());
  protected readonly status = signal<FiltroStatus>('todos');
  protected readonly busca = signal('');

  protected readonly filtrados = computed(() =>
    filtrarOrcamentos(this.lista(), { mes: this.mes(), status: this.status(), busca: this.busca() }),
  );
  protected readonly resumo = computed(() => resumoVendasMes(this.lista(), this.mes()));
  protected readonly contagem = computed(() => contarPorStatus(this.lista(), this.mes()));
  protected readonly todosOsMeses = computed(() => statusIgnoraMes(this.status()));

  // Detalhe
  protected readonly selecionado = signal<Orcamento | null>(null);
  protected readonly forma = signal<FormaPagamento | null>(null);
  protected readonly dataBoleto = signal('');
  protected readonly processando = signal(false);
  protected readonly ganchos = computed(() => totalGanchos(this.selecionado()?.produtos ?? []));
  protected readonly subtotal = computed(() => {
    const o = this.selecionado();
    return o ? (Number(o.valor) || 0) - (Number(o.frete) || 0) + (Number(o.desconto) || 0) : 0;
  });

  async ngOnInit(): Promise<void> {
    try {
      if (!this.orcamentoService.getOrcamentosSnapshot().length) await this.orcamentoService.carregarOrcamentos();
    } finally {
      this.carregando.set(false);
    }
  }

  protected vencido(o: Orcamento): boolean {
    return boletoVencido(o);
  }

  protected info(o: Orcamento) {
    return STATUS_INFO[o.status as StatusOrcamento] ?? STATUS_INFO.Aberto;
  }

  protected qtdItens(o: Orcamento): number {
    return (o.produtos ?? []).reduce((s, p) => s + (Number(p.quantidade) || 0), 0);
  }

  protected abrir(o: Orcamento): void {
    this.selecionado.set(o);
    this.forma.set((o.formaPagamento as FormaPagamento) ?? null);
    this.dataBoleto.set(paraInputData(o.dt_boleto));
  }

  protected fechar(): void {
    if (!this.processando()) this.selecionado.set(null);
  }

  protected podeCancelar(o: Orcamento): boolean {
    return podeCancelar(o);
  }

  protected finalizar(): void {
    const o = this.selecionado();
    if (!o) return;
    const pedido = { status: o.status, formaPagamento: this.forma(), dt_boleto: this.dataBoleto() || null };
    const problema = problemaAoFinalizar(pedido);
    if (problema) {
      this.alerta.info('Falta pouco', problema);
      return;
    }
    const novo = proximoStatus(pedido);
    const pergunta =
      novo === 'Aguardando Pagamento'
        ? `Registrar boleto de ${o.cliente?.nome} e aguardar o pagamento?`
        : `Confirmar o pagamento de ${o.cliente?.nome}?`;
    this.alerta.confirmar(novo === 'Finalizado' ? 'Receber pagamento' : 'Registrar boleto', pergunta, async (ok) => {
      if (!ok) return;
      const sucesso = await this.salvar({
        ...o,
        status: novo,
        formaPagamento: pedido.formaPagamento ?? undefined,
        dt_boleto: (pedido.formaPagamento === 'Boleto' ? pedido.dt_boleto : o.dt_boleto) as Date | undefined,
      });
      if (sucesso) {
        this.alerta.sucesso('Pronto', novo === 'Finalizado' ? 'Pagamento registrado.' : 'Boleto registrado. Aguardando pagamento.');
      }
    });
  }

  protected cancelar(): void {
    const o = this.selecionado();
    if (!o || !podeCancelar(o)) return;
    this.alerta.confirmar('Cancelar orçamento', `Cancelar o orçamento #${o.id} de ${o.cliente?.nome}?`, async (ok) => {
      if (!ok) return;
      if (await this.salvar({ ...o, status: 'Cancelado' })) this.alerta.sucesso('Pronto', 'Orçamento cancelado.');
    });
  }

  /** Grava a mudança; o serviço já mostra a mensagem de erro se falhar. */
  private async salvar(o: Orcamento): Promise<boolean> {
    this.processando.set(true);
    const ok = await this.orcamentoService.atualizar({ ...o, updated_at: new Date() });
    this.processando.set(false);
    if (ok) this.selecionado.set(null);
    return ok;
  }

  protected whatsapp(o: Orcamento): void {
    this.orcamentoService.enviarOrcamentoWhatsApp(o);
  }

  protected recibo(o: Orcamento): void {
    this.selecionado.set(null);
    void this.router.navigate(['/negocios/orcamentos', o.id, 'recibo']);
  }

  protected duplicar(o: Orcamento): void {
    this.alerta.confirmar('Duplicar orçamento', `Criar um novo orçamento com os mesmos produtos e cliente do #${o.id}?`, (ok) => {
      if (!ok) return;
      this.orcamentoService.duplicarOrcamento(o);
      this.selecionado.set(null);
      void this.router.navigate(['/negocios/orcamentos/novo']);
    });
  }
}
