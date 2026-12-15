import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { OrcamentoService } from '@app/core/services/orcamento.service';
import { TransacaoService } from '@app/core/services/transacao.service';
import { NegEstadoComponent } from '@app/features/negocios/components/neg-estado.component';
import { NegKpiCardComponent } from '@app/features/negocios/components/neg-kpi-card.component';
import { NegPageHeaderComponent } from '@app/features/negocios/components/neg-page-header.component';
import {
  dataLocal,
  gastosPorCategoria,
  intervaloDoMes,
  mesAtual,
  mesmoMes,
  pendenciasOrcamentos,
  resumoCaixa,
  rotuloMes,
  somarMes,
  ultimasDoMes,
  vendasDoMes,
} from '@app/features/negocios/utils/negocios-inicio';
import { GraficosComponent } from '@app/shared/components/graficos/graficos.component';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Início do Negócios: resumo do mês escolhido (caixa, vendas, gastos)
 * e o que pede atenção agora (orçamentos pendentes e vencidos).
 * Tudo calculado a partir das transações e orçamentos do usuário logado.
 */
@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    RouterLink,
    CurrencyPipe,
    DatePipe,
    GraficosComponent,
    NegPageHeaderComponent,
    NegKpiCardComponent,
    NegEstadoComponent,
  ],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
})
export class HomeComponent implements OnInit {
  private readonly transacaoService = inject(TransacaoService);
  private readonly orcamentoService = inject(OrcamentoService);

  private readonly transacoes = toSignal(this.transacaoService.transacoes$, { initialValue: [] });
  private readonly orcamentos = toSignal(this.orcamentoService.orcamento$, { initialValue: [] });

  protected readonly carregando = signal(true);
  protected readonly erro = signal<string | null>(null);

  protected readonly mes = signal(mesAtual());
  protected readonly rotulo = computed(() => rotuloMes(this.mes()));
  protected readonly ehMesAtual = computed(() => mesmoMes(this.mes(), mesAtual()));
  protected readonly intervalo = computed(() => intervaloDoMes(this.mes()));

  protected readonly caixa = computed(() => resumoCaixa(this.transacoes(), this.mes()));
  private readonly caixaAnterior = computed(() => resumoCaixa(this.transacoes(), somarMes(this.mes(), -1)));
  protected readonly comparacao = computed(() => {
    const atual = this.caixa().saldo;
    const antes = this.caixaAnterior();
    if (antes.quantidade === 0) return null;
    const dif = atual - antes.saldo;
    if (Math.abs(dif) < 0.005) return { texto: 'Igual ao mês anterior', sobe: null };
    return { texto: `${brl.format(Math.abs(dif))} ${dif > 0 ? 'a mais' : 'a menos'} que o mês anterior`, sobe: dif > 0 };
  });

  protected readonly pendencias = computed(() => pendenciasOrcamentos(this.orcamentos()));
  protected readonly temPendencias = computed(() => {
    const p = this.pendencias();
    return p.emAberto + p.aguardando > 0;
  });
  protected readonly vendas = computed(() => vendasDoMes(this.orcamentos(), this.mes()));
  protected readonly gastos = computed(() => gastosPorCategoria(this.transacoes(), this.mes()));
  protected readonly ultimas = computed(() => ultimasDoMes(this.transacoes(), this.mes()));

  protected readonly brl = (v: number) => brl.format(v);
  protected readonly dataLocal = dataLocal;

  async ngOnInit(): Promise<void> {
    await this.carregar();
  }

  protected async carregar(): Promise<void> {
    this.carregando.set(true);
    this.erro.set(null);
    try {
      // Os serviços guardam o resultado; só buscam no banco se ainda estiver vazio.
      await Promise.all([
        this.transacaoService.getTransacoesSnapshot().length ? null : this.transacaoService.carregarTransacoes(),
        this.orcamentoService.getOrcamentosSnapshot().length ? null : this.orcamentoService.carregarOrcamentos(),
      ]);
    } catch (e) {
      console.error('Início do Negócios: falha ao carregar', e);
      this.erro.set('Não foi possível carregar o resumo. Verifique a conexão e tente novamente.');
    } finally {
      this.carregando.set(false);
    }
  }

  protected mudarMes(delta: number): void {
    this.mes.update((m) => somarMes(m, delta));
  }

  protected irParaHoje(): void {
    this.mes.set(mesAtual());
  }
}
