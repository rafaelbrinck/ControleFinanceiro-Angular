import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { ContaDetalhada } from '@app/shared/models/conta';
import { CasaContaFormComponent } from '../../components/conta-form/casa-conta-form.component';
import { CasaEstadoComponent } from '../../components/casa-estado.component';
import { CasaKpiCardComponent } from '../../components/casa-kpi-card.component';
import { CasaPageHeaderComponent } from '../../components/casa-page-header.component';
import { CasaSeletorMesComponent } from '../../components/casa-seletor-mes.component';
import { CasaSheetComponent } from '../../components/casa-sheet.component';
import { BillsService } from '../../services/bills.service';
import { FamilyService } from '../../services/family.service';
import { agruparContas, diaMes, hojeIso, nomeDoMembro, resumoMes, rotuloVencimento, situacaoConta } from '../../utils/casa-contas';
import { MesRef, formatarReais, mesAtual, mesDoServico } from '../../utils/casa-mes';
import { formatarLinha, soDigitos } from '../../utils/boleto';

type Painel =
  | { modo: 'nova' }
  | { modo: 'editar'; conta: ContaDetalhada }
  | { modo: 'conta'; id: number }
  | { modo: 'pagar'; id: number };

/** Início da Casa: contas do mês da família. */
@Component({
  selector: 'app-contas-casa-dashboard',
  standalone: true,
  imports: [
    CasaPageHeaderComponent,
    CasaSeletorMesComponent,
    CasaKpiCardComponent,
    CasaEstadoComponent,
    CasaSheetComponent,
    CasaContaFormComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
})
export class ContasCasaDashboardComponent implements OnInit {
  private readonly familyService = inject(FamilyService);
  private readonly bills = inject(BillsService);
  private readonly alerta = inject(AlertaService);
  private readonly router = inject(Router);

  protected readonly familia = this.familyService.familiaAtual;
  protected readonly membros = this.familyService.membros;
  protected readonly categorias = this.familyService.categorias;
  protected readonly carregandoFamilia = this.familyService.carregando;
  protected readonly carregandoContas = this.bills.carregando;
  private readonly contas = this.bills.contas;

  protected readonly mesRef = signal<MesRef>(mesAtual());
  protected readonly painel = signal<Painel | null>(null);
  protected readonly pagador = signal<number | null>(null);
  protected readonly ocupado = signal(false);
  protected readonly sugerirImportacao = signal(false);
  protected readonly importando = signal(false);
  /** Id da conta cujo código acabou de ser copiado (o botão mostra "Código copiado"). */
  protected readonly copiado = signal<number | null>(null);
  protected readonly linha = formatarLinha;
  private timerCopiado?: ReturnType<typeof setTimeout>;
  protected readonly nomeFamiliaNova = signal('');
  protected readonly criandoFamilia = signal(false);
  /** Família já foi procurada ao menos uma vez (evita piscar "crie sua família"). */
  protected readonly familiaVerificada = signal(false);

  protected readonly reais = formatarReais;
  protected readonly nome = nomeDoMembro;
  protected readonly dia = diaMes;
  protected readonly hoje = signal(hojeIso());

  protected readonly resumo = computed(() => resumoMes(this.contas(), this.membros().length, this.hoje()));
  protected readonly grupos = computed(() => {
    const g = agruparContas(this.contas(), this.hoje());
    return [
      { chave: 'vencidas', titulo: 'Vencidas', itens: g.vencidas },
      { chave: 'avencer', titulo: 'A pagar', itens: g.aVencer },
      { chave: 'pagas', titulo: 'Pagas', itens: g.pagas },
    ].filter((x) => x.itens.length);
  });

  protected readonly contaAberta = computed(() => {
    const p = this.painel();
    if (!p || (p.modo !== 'conta' && p.modo !== 'pagar')) return null;
    return this.contas().find((c) => c.id === p.id) ?? null;
  });

  protected readonly tituloPainel = computed(() => {
    const p = this.painel();
    if (!p) return '';
    if (p.modo === 'nova') return 'Nova conta';
    if (p.modo === 'editar') return 'Editar conta';
    if (p.modo === 'pagar') return 'Quem pagou?';
    return this.contaAberta()?.descricao ?? 'Conta';
  });

  async ngOnInit(): Promise<void> {
    await this.familyService.carregarFamiliaDoUsuario();
    this.familiaVerificada.set(true);
    if (this.familia()) await this.carregarMes();
  }

  protected async trocarMes(ref: MesRef): Promise<void> {
    this.mesRef.set(ref);
    this.painel.set(null);
    await this.carregarMes();
  }

  protected async carregarMes(): Promise<void> {
    const familia = this.familia();
    if (!familia) return;
    this.hoje.set(hojeIso());
    this.sugerirImportacao.set(false);
    const { mes, ano } = mesDoServico(this.mesRef());
    const contas = await this.bills.buscarPorMes(familia.id, mes, ano, true);
    const importadas = await this.bills.sincronizarContasFixasDoMes(familia.id, mes, ano, contas);
    if (importadas.length) {
      this.alerta.sucesso('Contas fixas', `${importadas.length} ${importadas.length === 1 ? 'conta fixa lançada' : 'contas fixas lançadas'} neste mês.`);
      return;
    }
    if (!contas.length) {
      const modelos = await this.bills.buscarTemplatesContasFixas(familia.id, mes, ano);
      this.sugerirImportacao.set(this.bills.filtrarFixasPendentes(modelos, this.contas()).length > 0);
    }
  }

  protected async importarFixas(): Promise<void> {
    const familia = this.familia();
    if (!familia || this.importando()) return;
    this.importando.set(true);
    try {
      const { mes, ano } = mesDoServico(this.mesRef());
      const importadas = await this.bills.sincronizarContasFixasDoMes(familia.id, mes, ano, this.contas());
      this.sugerirImportacao.set(false);
      if (importadas.length) this.alerta.sucesso('Contas fixas', `${importadas.length} ${importadas.length === 1 ? 'conta lançada' : 'contas lançadas'}.`);
      else this.alerta.info('Contas fixas', 'Não há contas fixas para lançar neste mês.');
    } finally {
      this.importando.set(false);
    }
  }

  protected novaConta(): void {
    if (!this.categorias().length) {
      if (this.familyService.ehAdmin()) {
        this.alerta.confirmar('Antes, as categorias', 'Crie ao menos uma categoria (ex.: Moradia, Mercado). Ir para Categorias agora?', (ok) => {
          if (ok) void this.router.navigate(['/contas-casa/categorias']);
        });
      } else {
        this.alerta.info('Antes, as categorias', 'Peça a quem administra a família para criar as categorias.');
      }
      return;
    }
    this.painel.set({ modo: 'nova' });
  }

  protected abrir(c: ContaDetalhada): void {
    this.painel.set({ modo: 'conta', id: c.id });
  }

  /** Bolinha da lista: conta aberta → "quem pagou?"; paga → detalhes. */
  protected tocarStatus(c: ContaDetalhada): void {
    if (c.pago) this.abrir(c);
    else this.pagar(c);
  }

  protected pagar(c: ContaDetalhada): void {
    this.pagador.set(this.familyService.membroLogado()?.id ?? null);
    this.painel.set({ modo: 'pagar', id: c.id });
  }

  protected editar(c: ContaDetalhada): void {
    this.painel.set({ modo: 'editar', conta: c });
  }

  protected async confirmarPagamento(): Promise<void> {
    const c = this.contaAberta();
    const quem = this.pagador();
    if (!c || !quem || this.ocupado()) return;
    this.ocupado.set(true);
    const ok = await this.bills.alternarPago(c.id, true, quem);
    this.ocupado.set(false);
    if (!ok) {
      this.alerta.erro('Não foi possível marcar', 'Confira a internet e tente de novo.');
      return;
    }
    this.painel.set(null);
    this.alerta.sucesso('Conta paga', `"${c.descricao}" · ${this.reais(c.valor)}`);
  }

  protected desfazerPagamento(c: ContaDetalhada): void {
    this.alerta.confirmar('Desfazer pagamento', `"${c.descricao}" volta a ficar em aberto.`, async (ok) => {
      if (!ok) return;
      const feito = await this.bills.alternarPago(c.id, false, null);
      if (!feito) this.alerta.erro('Não foi possível desfazer', 'Confira a internet e tente de novo.');
    });
  }

  protected excluir(c: ContaDetalhada): void {
    this.alerta.confirmar('Excluir conta', `Excluir "${c.descricao}" (${this.reais(c.valor)})? Some para toda a família.`, async (ok) => {
      if (!ok) return;
      this.painel.set(null);
      const feito = await this.bills.deletar(c.id);
      if (!feito) this.alerta.erro('Não foi possível excluir', 'Confira a internet e tente de novo.');
    });
  }

  /** Copia só os números da linha digitável, que é o que o app do banco aceita. */
  protected async copiarCodigo(c: ContaDetalhada): Promise<void> {
    const codigo = soDigitos(c.codigo_boleto);
    if (!codigo) return;
    try {
      await navigator.clipboard.writeText(codigo);
    } catch {
      this.alerta.info('Não deu para copiar', 'Toque e segure no código acima para copiar.');
      return;
    }
    this.copiado.set(c.id);
    clearTimeout(this.timerCopiado);
    this.timerCopiado = setTimeout(() => this.copiado.set(null), 4000);
    this.alerta.sucesso('Código copiado', 'No app do banco, vá em "Pagar boleto" e cole o código.');
  }

  protected situacao(c: ContaDetalhada): string {
    return situacaoConta(c, this.hoje());
  }

  protected vencimento(c: ContaDetalhada): string {
    return rotuloVencimento(c, this.hoje());
  }

  protected quemPagou(c: ContaDetalhada): string {
    const m = this.membros().find((x) => x.id === Number(c.pago_por));
    return m ? this.nome(m) : 'alguém da família';
  }

  protected totalDe(itens: readonly ContaDetalhada[]): number {
    return itens.reduce((s, c) => s + (Number(c.valor) || 0), 0);
  }

  protected async criarFamilia(): Promise<void> {
    const nome = this.nomeFamiliaNova().trim();
    if (!nome) {
      this.alerta.info('Falta o nome', 'Dê um nome para a família (ex.: Família Silva).');
      return;
    }
    this.criandoFamilia.set(true);
    try {
      const familia = await this.familyService.criarFamilia(nome);
      if (!familia) {
        this.alerta.erro('Não foi possível criar', 'Tente de novo em instantes.');
        return;
      }
      this.alerta.sucesso('Família criada', 'Agora crie as categorias e convide quem mora com você.');
      this.nomeFamiliaNova.set('');
      await this.carregarMes();
    } finally {
      this.criandoFamilia.set(false);
    }
  }
}
