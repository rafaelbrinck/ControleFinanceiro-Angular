import { Component, computed, input } from '@angular/core';
import { ChartConfiguration, ChartData } from 'chart.js';
import { NgChartsModule } from 'ng2-charts';
import { ExercicioRegistro } from '@app/shared/models/dieta';
import { dataEfetiva, formatarDuracao, inicioSemanaLocal } from '../../../utils/dieta-datas';
import { DietaEmptyStateComponent } from '../../empty-state/dieta-empty-state.component';

/** Semanas exibidas (incluindo a atual). */
const SEMANAS = 12;
const fmtSemana = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });

export interface SemanaExercicio {
  inicio: Date;
  segundos: number;
  /** Minutos arredondados a partir do total de segundos da semana. */
  minutos: number;
  sessoes: number;
}

/**
 * Minutos de exercício por semana (segunda a domingo, horário local), das últimas
 * semanas até a atual. Semanas sem registro aparecem como 0 — é um zero real,
 * não um dado estimado. Datas futuras são ignoradas. Exportado para testes.
 */
export function agruparPorSemana(
  registros: ExercicioRegistro[],
  agora: Date = new Date(),
  semanas = SEMANAS,
): SemanaExercicio[] {
  const atual = inicioSemanaLocal(agora);
  const lista: SemanaExercicio[] = [];
  for (let i = semanas - 1; i >= 0; i--) {
    lista.push({
      inicio: new Date(atual.getFullYear(), atual.getMonth(), atual.getDate() - i * 7),
      segundos: 0,
      minutos: 0,
      sessoes: 0,
    });
  }
  const primeira = lista[0]!.inicio.getTime();
  const limite = agora.getTime();
  const chave = (d: Date) => d.getTime();
  const indice = new Map(lista.map((s, i) => [chave(s.inicio), i]));

  for (const r of registros) {
    const d = dataEfetiva(r);
    const t = d.getTime();
    if (!Number.isFinite(t) || t > limite || t < primeira) continue;
    const i = indice.get(chave(inicioSemanaLocal(d)));
    if (i === undefined) continue;
    lista[i]!.segundos += Math.max(0, Math.trunc(r.tempo));
    lista[i]!.sessoes++;
  }
  for (const s of lista) s.minutos = Math.round(s.segundos / 60);
  return lista;
}

/** Gráfico de barras: tempo de exercício por semana (chart.js via ng2-charts). */
@Component({
  selector: 'app-dieta-exercicio-grafico',
  standalone: true,
  imports: [NgChartsModule, DietaEmptyStateComponent],
  template: `
    @if (temDados()) {
      <div class="grafico">
        <canvas baseChart [data]="dados()" [options]="opcoes" chartType="bar" role="img"
                aria-label="Gráfico de minutos de exercício por semana nas últimas 12 semanas"></canvas>
      </div>
      <p class="small text-muted mb-0 mt-2">
        Média: <strong class="text-dark">{{ media() }}</strong> por semana nas últimas {{ semanas().length }} semanas.
      </p>
    } @else {
      <app-dieta-empty-state
        icone="bi-bar-chart"
        titulo="Sem treinos nas últimas semanas"
        descricao="Seus minutos de exercício por semana aparecerão aqui."
        [compacto]="true"
      />
    }
  `,
  styles: `
    .grafico { position: relative; height: 220px; }
    @media (min-width: 992px) { .grafico { height: 260px; } }
  `,
})
export class DietaExercicioGraficoComponent {
  readonly registros = input.required<ExercicioRegistro[]>();

  readonly semanas = computed(() => agruparPorSemana(this.registros()));
  readonly temDados = computed(() => this.semanas().some((s) => s.sessoes > 0));

  readonly media = computed(() => {
    const s = this.semanas();
    const total = s.reduce((soma, x) => soma + x.segundos, 0);
    return formatarDuracao(Math.round(total / s.length));
  });

  readonly dados = computed<ChartData<'bar'>>(() => {
    const s = this.semanas();
    const ultima = s.length - 1;
    return {
      labels: s.map((x) => fmtSemana.format(x.inicio)),
      datasets: [
        {
          label: 'Minutos',
          data: s.map((x) => x.minutos),
          backgroundColor: s.map((_, i) => (i === ultima ? '#ea580c' : '#fdba74')),
          borderRadius: 6,
          maxBarThickness: 28,
        },
      ],
    };
  });

  readonly opcoes: ChartConfiguration<'bar'>['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (itens) => (itens[0] ? `Semana de ${itens[0].label}` : ''),
          label: (item) => {
            const s = this.semanas()[item.dataIndex];
            if (!s) return '';
            return `${formatarDuracao(s.segundos)} · ${s.sessoes} ${s.sessoes === 1 ? 'sessão' : 'sessões'}`;
          },
        },
      },
    },
    scales: {
      x: { grid: { display: false }, ticks: { font: { size: 10 }, maxRotation: 0, autoSkip: true } },
      y: {
        beginAtZero: true,
        grid: { color: '#f1f5f9' },
        ticks: { font: { size: 10 }, precision: 0, callback: (v) => `${v} min` },
      },
    },
  };
}
