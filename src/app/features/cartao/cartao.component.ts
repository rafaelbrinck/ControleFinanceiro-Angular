import { CurrencyPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AlertaService } from '@app/core/services/alerta.service';
import { CartoesService } from '@app/core/services/cartao.service';
import { TransacaoService } from '@app/core/services/transacao.service';
import { NegEstadoComponent } from '@app/features/negocios/components/neg-estado.component';
import { NegPageHeaderComponent } from '@app/features/negocios/components/neg-page-header.component';
import { NegSeletorMesComponent } from '@app/features/negocios/components/neg-seletor-mes.component';
import { NegSheetComponent } from '@app/features/negocios/components/neg-sheet.component';
import { faturaDoCartao, formatarValorCampo, valorDosDigitos } from '@app/features/negocios/utils/negocios-extrato';
import { mesAtual } from '@app/features/negocios/utils/negocios-inicio';
import { Cartao } from '@app/shared/models/cartao';

const CORES = [
  'linear-gradient(135deg, #1e293b, #0f172a)',
  'linear-gradient(135deg, #6366f1, #4338ca)',
  'linear-gradient(135deg, #ec4899, #be185d)',
  'linear-gradient(135deg, #0ea5e9, #0369a1)',
  'linear-gradient(135deg, #f59e0b, #b45309)',
];

interface Rascunho {
  id?: number;
  nome: string;
  limite: number;
  dia: number | null;
}

/** Cartões de crédito do Negócios: fatura do mês e limite disponível. */
@Component({
  selector: 'app-cartoes',
  standalone: true,
  imports: [CurrencyPipe, NegPageHeaderComponent, NegSeletorMesComponent, NegEstadoComponent, NegSheetComponent],
  templateUrl: './cartao.component.html',
  styleUrls: ['./cartao.component.css'],
})
export class CartoesComponent implements OnInit {
  private readonly cartoesService = inject(CartoesService);
  private readonly transacaoService = inject(TransacaoService);
  private readonly alerta = inject(AlertaService);

  private readonly cartoes = toSignal(this.cartoesService.cartoes$, { initialValue: [] as Cartao[] });
  private readonly transacoes = toSignal(this.transacaoService.transacoes$, { initialValue: [] });

  protected readonly carregando = signal(true);
  protected readonly mes = signal(mesAtual());

  protected readonly itens = computed(() =>
    this.cartoes().map((c, i) => ({
      cartao: c,
      cor: CORES[i % CORES.length]!,
      fatura: faturaDoCartao(this.transacoes(), c.id!, Number(c.limite) || 0, this.mes()),
    })),
  );

  // Painel de cadastro/edição
  protected readonly rascunho = signal<Rascunho | null>(null);
  protected readonly limiteTexto = computed(() => formatarValorCampo(this.rascunho()?.limite ?? 0));
  protected readonly tentouSalvar = signal(false);
  protected readonly salvando = signal(false);
  protected readonly erros = computed(() => {
    const r = this.rascunho();
    const e: { nome?: string; limite?: string; dia?: string } = {};
    if (!r) return e;
    if (!r.nome.trim()) e.nome = 'Informe o nome do cartão.';
    if (!(r.limite > 0)) e.limite = 'Informe um limite maior que zero.';
    if (!r.dia || r.dia < 1 || r.dia > 31) e.dia = 'Use um dia entre 1 e 31.';
    return e;
  });

  async ngOnInit(): Promise<void> {
    try {
      await Promise.all([
        this.cartoesService.carregarCartoes(),
        this.transacaoService.getTransacoesSnapshot().length ? null : this.transacaoService.carregarTransacoes(),
      ]);
    } finally {
      this.carregando.set(false);
    }
  }

  protected abrir(c?: Cartao): void {
    this.tentouSalvar.set(false);
    this.rascunho.set(
      c ? { id: c.id, nome: c.nome, limite: Number(c.limite) || 0, dia: c.dia_pagamento ?? null } : { nome: '', limite: 0, dia: 10 },
    );
  }

  protected fechar(): void {
    if (!this.salvando()) this.rascunho.set(null);
  }

  protected alterar(campo: 'nome' | 'dia', valor: string): void {
    this.rascunho.update((r) => r && { ...r, [campo]: campo === 'dia' ? (valor ? Number(valor) : null) : valor });
  }

  protected digitarLimite(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    this.rascunho.update((r) => r && { ...r, limite: valorDosDigitos(input.value) });
    input.value = this.limiteTexto();
  }

  protected async salvar(): Promise<void> {
    const r = this.rascunho();
    this.tentouSalvar.set(true);
    if (!r || Object.keys(this.erros()).length || this.salvando()) return;
    this.salvando.set(true);
    const ok = await this.cartoesService.salvar({ id: r.id, nome: r.nome.trim(), limite: r.limite, dia_pagamento: r.dia! });
    this.salvando.set(false);
    if (!ok) {
      this.alerta.erro('Erro', 'Não foi possível salvar o cartão. Tente novamente.');
      return;
    }
    this.alerta.sucesso('Pronto', r.id ? 'Cartão atualizado.' : 'Cartão cadastrado.');
    this.rascunho.set(null);
  }

  protected excluir(c: Cartao): void {
    if (!c.id) return;
    this.alerta.confirmar('Excluir cartão', `Excluir o cartão "${c.nome}"? Isso não pode ser desfeito.`, async (ok) => {
      if (!ok) return;
      const sucesso = await this.cartoesService.deletar(c.id!);
      if (sucesso) this.alerta.sucesso('Pronto', 'Cartão excluído.');
      else this.alerta.erro('Não foi possível excluir', 'O cartão pode estar ligado a transações lançadas.');
    });
  }
}
