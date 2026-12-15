import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ChartConfiguration, ChartData } from 'chart.js';
import { NgChartsModule } from 'ng2-charts';
import { DietaAguaService } from '../../../services/dieta-agua.service';
import { DietaAlimentacaoService } from '../../../services/dieta-alimentacao.service';
import { DietaExercicioService } from '../../../services/dieta-exercicio.service';
import { DietaPesoService } from '../../../services/dieta-peso.service';
import { formatarDuracao, formatarInteiro, formatarPeso, inicioSemanaLocal } from '../../../utils/dieta-datas';
import { calcularResumoSemanal } from '../../../utils/dieta-resumo-semanal';
import { DietaSecaoEstadoComponent } from '../../secao-estado/dieta-secao-estado.component';

const fmtDiaMes = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });

/** "Sua semana": calorias por dia × meta e os principais números da semana. */
@Component({
  selector: 'app-dieta-resumo-semanal',
  standalone: true,
  imports: [NgChartsModule, DietaSecaoEstadoComponent],
  host: { class: 'd-block' },
  template: `
    <section class="card border-0 shadow-sm rounded-4" aria-labelledby="semana-titulo">
      <div class="card-body p-3 p-md-4">
        <div class="d-flex align-items-center justify-content-between gap-2 mb-3 flex-wrap">
          <div>
            <h2 id="semana-titulo" class="h6 fw-bold mb-0">
              <i class="bi bi-calendar-week text-dieta me-1" aria-hidden="true"></i> Sua semana
            </h2>
            <p class="small text-muted mb-0">{{ periodo() }}</p>
          </div>
          <div class="btn-group btn-group-sm" role="group" aria-label="Escolher semana">
            <button type="button" class="btn" [class.btn-success]="deslocamento() === -1" [class.btn-light]="deslocamento() !== -1"
                    [attr.aria-pressed]="deslocamento() === -1" (click)="deslocamento.set(-1)">Semana passada</button>
            <button type="button" class="btn" [class.btn-success]="deslocamento() === 0" [class.btn-light]="deslocamento() !== 0"
                    [attr.aria-pressed]="deslocamento() === 0" (click)="deslocamento.set(0)">Esta semana</button>
          </div>
        </div>

        @switch (estado()) {
          @case ('pronto') {
            @let r = resumo()!;
            <div class="grafico">
              <canvas baseChart [data]="dados()" [options]="opcoes" chartType="bar" role="img"
                      aria-label="Calorias por dia da semana em relação à meta"></canvas>
            </div>

            <div class="numeros mt-3">
              <div class="numero">
                <span class="numero-rotulo">Média por dia</span>
                <span class="numero-valor">{{ r.kcalMedia !== null ? fmt(r.kcalMedia) + ' kcal' : '—' }}</span>
                <span class="numero-extra">
                  @if (metaCalorias()) {
                    {{ r.diasDentroMeta }} {{ r.diasDentroMeta === 1 ? 'dia' : 'dias' }} dentro da meta
                  } @else {
                    {{ r.diasComRegistro }} {{ r.diasComRegistro === 1 ? 'dia' : 'dias' }} com registro
                  }
                </span>
              </div>
              <div class="numero">
                <span class="numero-rotulo">Proteína média</span>
                <span class="numero-valor">{{ r.proteinaMedia !== null ? dec(r.proteinaMedia) + ' g' : '—' }}</span>
                <span class="numero-extra">{{ metaProteinas() ? 'meta: ' + metaProteinas() + ' g/dia' : 'sem meta definida' }}</span>
              </div>
              <div class="numero">
                <span class="numero-rotulo">Água</span>
                <span class="numero-valor">{{ r.diasAguaMeta }} {{ r.diasAguaMeta === 1 ? 'dia' : 'dias' }}</span>
                <span class="numero-extra">com a meta batida</span>
              </div>
              <div class="numero">
                <span class="numero-rotulo">Treinos</span>
                <span class="numero-valor">{{ r.treinos.sessoes }}</span>
                <span class="numero-extra">{{ r.treinos.segundos ? duracao(r.treinos.segundos) + ' no total' : 'nenhum treino' }}</span>
              </div>
              <div class="numero numero--largo">
                <span class="numero-rotulo">Peso médio</span>
                <span class="numero-valor">{{ r.peso.media !== null ? peso(r.peso.media) + ' kg' : '—' }}</span>
                <span class="numero-extra" [class.text-success]="(r.peso.variacao ?? 0) < 0">
                  @if (r.peso.variacao !== null) {
                    {{ r.peso.variacao > 0 ? '+' : r.peso.variacao < 0 ? '−' : '' }}{{ peso(abs(r.peso.variacao)) }} kg vs. semana anterior
                  } @else if (r.peso.media === null) {
                    sem pesagem nesta semana
                  } @else {
                    sem pesagem na semana anterior
                  }
                </span>
              </div>
            </div>
          }
          @case ('erro') {
            <app-dieta-secao-estado estado="erro" [mensagem]="erro()" (tentarNovamente)="carregar(true)" />
          }
          @default {
            <app-dieta-secao-estado [linhas]="5" />
          }
        }
      </div>
    </section>
  `,
  styles: `
    .text-dieta { color: var(--dieta-accent, #059669); }
    .grafico { position: relative; height: 200px; }
    @media (min-width: 992px) { .grafico { height: 240px; } }
    .numeros { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.5rem; }
    @media (min-width: 768px) { .numeros { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
    .numero { display: flex; flex-direction: column; padding: 0.6rem 0.75rem; border-radius: 0.9rem; background: #f8fafc; min-width: 0; }
    .numero--largo { grid-column: 1 / -1; }
    @media (min-width: 768px) { .numero--largo { grid-column: auto; } }
    .numero-rotulo { font-size: 0.7rem; font-weight: 700; text-transform: uppercase; color: #94a3b8; }
    .numero-valor { font-size: 1.1rem; font-weight: 800; color: #0f172a; }
    .numero-extra { font-size: 0.72rem; color: #64748b; }
    .btn-group .btn { font-weight: 600; }
  `,
})
export class DietaResumoSemanalComponent implements OnInit {
  private readonly alimentacao = inject(DietaAlimentacaoService);
  private readonly agua = inject(DietaAguaService);
  private readonly exercicio = inject(DietaExercicioService);
  private readonly pesoService = inject(DietaPesoService);

  /** 0 = esta semana, -1 = semana passada. */
  protected readonly deslocamento = signal<0 | -1>(0);

  protected readonly fmt = formatarInteiro;
  protected readonly peso = formatarPeso;
  protected readonly duracao = formatarDuracao;
  protected readonly abs = Math.abs;
  protected readonly dec = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n);

  private readonly fontes = computed(() => [
    this.alimentacao.historico.estado(),
    this.alimentacao.resumo.estado(),
    this.agua.recentes.estado(),
    this.exercicio.historico.estado(),
    this.pesoService.historico.estado(),
  ]);

  protected readonly estado = computed(() => {
    const f = this.fontes();
    if (f.some((s) => s.estado === 'erro')) return 'erro';
    return f.every((s) => s.estado === 'pronto') ? 'pronto' : 'carregando';
  });
  protected readonly erro = computed(() => this.fontes().find((s) => s.estado === 'erro')?.erro ?? null);

  protected readonly metaCalorias = computed(() => this.alimentacao.resumo.estado().dados?.metaCalorias ?? null);
  protected readonly metaProteinas = computed(() => this.alimentacao.resumo.estado().dados?.metaProteinas ?? null);

  private readonly inicio = computed(() => {
    const atual = inicioSemanaLocal(new Date());
    return new Date(atual.getFullYear(), atual.getMonth(), atual.getDate() + 7 * this.deslocamento());
  });

  protected readonly periodo = computed(() => {
    const i = this.inicio();
    const f = new Date(i.getFullYear(), i.getMonth(), i.getDate() + 6);
    return `${fmtDiaMes.format(i)} a ${fmtDiaMes.format(f)}`;
  });

  protected readonly resumo = computed(() => {
    if (this.estado() !== 'pronto') return null;
    return calcularResumoSemanal({
      alimentos: this.alimentacao.historico.estado().dados ?? [],
      agua: this.agua.recentes.estado().dados?.registros ?? [],
      exercicios: this.exercicio.historico.estado().dados ?? [],
      pesos: this.pesoService.historico.estado().dados ?? [],
      metaCalorias: this.metaCalorias(),
      metaAguaMl: this.agua.recentes.estado().dados?.metaMl ?? 2000,
      inicio: this.inicio(),
    });
  });

  protected readonly dados = computed<ChartData<'bar'>>(() => {
    const r = this.resumo();
    const dias = r?.dias ?? [];
    const meta = this.metaCalorias();
    const cor = (d: (typeof dias)[number]) => {
      if (!meta) return '#6ee7b7';
      if (d.kcal > meta * 1.1) return '#fca5a5';
      return d.dentroMeta ? '#059669' : '#6ee7b7';
    };
    const datasets: ChartData<'bar'>['datasets'] = [
      { label: 'Calorias', data: dias.map((d) => d.kcal), backgroundColor: dias.map(cor), borderRadius: 6, maxBarThickness: 32, order: 2 },
    ];
    if (meta) {
      datasets.push({
        // Linha da meta desenhada como dataset de linha dentro do gráfico de barras.
        type: 'line' as never,
        label: 'Meta',
        data: dias.map(() => meta),
        borderColor: '#0f172a',
        borderDash: [6, 4],
        borderWidth: 1.5,
        pointRadius: 0,
        order: 1,
      } as never);
    }
    return { labels: dias.map((d) => d.sigla), datasets };
  });

  readonly opcoes: ChartConfiguration<'bar'>['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (item) => `${item.dataset.label}: ${formatarInteiro(Number(item.raw) || 0)} kcal`,
        },
      },
    },
    scales: {
      x: { grid: { display: false }, ticks: { font: { size: 11 } } },
      y: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { font: { size: 10 }, precision: 0 } },
    },
  };

  ngOnInit(): void {
    this.carregar();
  }

  protected carregar(forcar = false): void {
    void this.alimentacao.historico.carregar(forcar);
    void this.alimentacao.resumo.carregar(forcar);
    void this.agua.recentes.carregar(forcar);
    void this.exercicio.historico.carregar(forcar);
    void this.pesoService.historico.carregar(forcar);
  }
}
