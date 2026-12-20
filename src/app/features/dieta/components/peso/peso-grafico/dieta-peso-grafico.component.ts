import { corDoTema, corDoTemaComAlfa } from '@app/core/tema/cor-tema';
import { Component, computed, input, signal } from '@angular/core';
import { ChartConfiguration, ChartData } from 'chart.js';
import { NgChartsModule } from 'ng2-charts';
import { PesoRegistro } from '@app/shared/models/dieta';
import { dataEfetiva, formatarPeso } from '../../../utils/dieta-datas';
import { DietaEmptyStateComponent } from '../../empty-state/dieta-empty-state.component';

type Periodo = '30' | '90' | '365' | 'tudo';

const DIA_MS = 24 * 60 * 60 * 1000;
const fmtEixo = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });
const fmtTooltip = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });

/**
 * Gráfico de evolução do peso (chart.js via ng2-charts, já usados no projeto).
 * Eixo X linear em milissegundos: o espaçamento respeita as datas reais
 * sem precisar de adaptador de datas.
 */
@Component({
  selector: 'app-dieta-peso-grafico',
  standalone: true,
  imports: [NgChartsModule, DietaEmptyStateComponent],
  template: `
    <div class="d-flex flex-wrap gap-1 mb-3" role="group" aria-label="Período do gráfico">
      @for (p of periodos; track p.valor) {
        <button
          type="button"
          class="btn btn-sm rounded-pill px-3 periodo"
          [class.periodo--ativo]="periodo() === p.valor"
          [attr.aria-pressed]="periodo() === p.valor"
          (click)="periodo.set(p.valor)"
        >
          {{ p.rotulo }}
        </button>
      }
    </div>

    @if (pontos().length >= 2) {
      <div class="grafico">
        <canvas baseChart [data]="dados()" [options]="opcoes" chartType="line"
                [attr.aria-label]="'Gráfico de evolução do peso com ' + pontos().length + ' pesagens'" role="img"></canvas>
      </div>
      @if (variacaoPeriodo(); as v) {
        <p class="small text-muted mb-0 mt-2">
          No período: <strong class="text-dark">{{ v }}</strong>
        </p>
      }
    } @else {
      <app-dieta-empty-state
        icone="bi-graph-down"
        [titulo]="registros().length < 2 ? 'Seu gráfico aparece aqui' : 'Poucas pesagens neste período'"
        [descricao]="registros().length < 2
          ? 'Com duas ou mais pesagens você verá a curva da sua evolução.'
          : 'Escolha um período maior para ver a evolução.'"
        [compacto]="true"
      />
    }
  `,
  styles: `
    .grafico { position: relative; height: 240px; }
    @media (min-width: 992px) { .grafico { height: 280px; } }
    .periodo { background: #f1f5f9; color: #475569; font-weight: 600; min-height: 36px; }
    .periodo--ativo { background: var(--dieta-accent, #059669); color: #fff; }
  `,
})
export class DietaPesoGraficoComponent {
  /** Histórico completo (qualquer ordem). */
  readonly registros = input.required<PesoRegistro[]>();

  readonly periodo = signal<Periodo>('90');
  readonly periodos: { valor: Periodo; rotulo: string }[] = [
    { valor: '30', rotulo: '30 dias' },
    { valor: '90', rotulo: '90 dias' },
    { valor: '365', rotulo: '1 ano' },
    { valor: 'tudo', rotulo: 'Tudo' },
  ];

  readonly pontos = computed(() => {
    const p = this.periodo();
    const limite = p === 'tudo' ? -Infinity : Date.now() - Number(p) * DIA_MS;
    return this.registros()
      .map((r) => ({ x: dataEfetiva(r).getTime(), y: r.peso }))
      .filter((pt) => pt.x >= limite)
      .sort((a, b) => a.x - b.x);
  });

  readonly variacaoPeriodo = computed(() => {
    const pts = this.pontos();
    if (pts.length < 2) return null;
    const d = Math.round((pts.at(-1)!.y - pts[0]!.y) * 100) / 100;
    if (d === 0) return 'peso estável';
    return `${d > 0 ? '+' : '−'}${formatarPeso(Math.abs(d))} kg`;
  });

  readonly dados = computed<ChartData<'line', { x: number; y: number }[]>>(() => {
    const pts = this.pontos();
    return {
      datasets: [
      {
        label: 'Peso',
        data: pts,
        borderColor: corDoTema('--tema-dieta', '#059669'),
        backgroundColor: corDoTemaComAlfa('--tema-dieta-rgb', '5, 150, 105', 0.12),
        pointBackgroundColor: corDoTema('--tema-dieta', '#059669'),
        pointRadius: pts.length > 40 ? 0 : 3,
        pointHoverRadius: 5,
        borderWidth: 2.5,
        tension: 0.3,
        fill: true,
      },
      ],
    };
  });

  readonly opcoes: ChartConfiguration<'line'>['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'nearest', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (itens) => (itens[0] ? fmtTooltip.format(new Date(Number(itens[0].parsed.x))) : ''),
          label: (item) => `${formatarPeso(Number(item.parsed.y))} kg`,
        },
      },
    },
    scales: {
      x: {
        type: 'linear',
        grid: { display: false },
        ticks: {
          maxTicksLimit: 6,
          font: { size: 10 },
          callback: (v) => fmtEixo.format(new Date(Number(v))),
        },
      },
      y: {
        grid: { color: '#f1f5f9' },
        ticks: { font: { size: 10 }, callback: (v) => `${formatarPeso(Number(v))}` },
        grace: '5%',
      },
    },
  };
}
