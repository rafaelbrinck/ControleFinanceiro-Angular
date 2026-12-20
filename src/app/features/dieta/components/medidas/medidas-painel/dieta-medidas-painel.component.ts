import { corDoTema, corDoTemaComAlfa } from '@app/core/tema/cor-tema';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ChartConfiguration, ChartData } from 'chart.js';
import { NgChartsModule } from 'ng2-charts';
import { AlertaService } from '@app/core/services/alerta.service';
import { DietaMedidasService } from '../../../services/dieta-medidas.service';
import {
  ChaveMedida,
  MEDIDAS,
  MedidaRegistro,
  dataDoIso,
  defMedida,
  formatarMedida,
  pontosDaMedida,
  resumirMedidas,
  textoDiferenca,
  ultimosValores,
} from '../../../utils/dieta-medidas';
import { DietaEmptyStateComponent } from '../../empty-state/dieta-empty-state.component';
import { DietaSecaoEstadoComponent } from '../../secao-estado/dieta-secao-estado.component';
import { DietaSheetComponent } from '../../sheet/dieta-sheet.component';
import { DietaMedidasFormComponent } from '../medidas-form/dieta-medidas-form.component';

type Painel = { modo: 'novo' } | { modo: 'editar'; registro: MedidaRegistro };

const fmtCurta = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });
const fmtLonga = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });

/** Aba "Medidas" da tela Meu Peso: resumo por medida, gráfico e histórico. */
@Component({
  selector: 'app-dieta-medidas-painel',
  standalone: true,
  imports: [NgChartsModule, DietaEmptyStateComponent, DietaSecaoEstadoComponent, DietaSheetComponent, DietaMedidasFormComponent],
  template: `
    @switch (historico().estado) {
      @case ('pronto') {
        @if (registros().length === 0) {
          <div class="card border-0 shadow-sm rounded-4">
            <div class="card-body p-3 p-md-4">
              <app-dieta-empty-state icone="bi-rulers" titulo="Nenhuma medida registrada"
                descricao="A balança não conta tudo: cintura e quadril mostram a evolução mesmo quando o peso para.">
                <button type="button" class="btn btn-success rounded-pill px-4 fw-bold" (click)="abrirNovo()">
                  <i class="bi bi-plus-lg me-1" aria-hidden="true"></i> Registrar primeiras medidas
                </button>
              </app-dieta-empty-state>
            </div>
          </div>
        } @else {
          <section class="resumo mb-3" aria-label="Medidas atuais">
            @for (r of resumo(); track r.def.chave) {
              <button type="button" class="medida card border-0 shadow-sm text-start"
                [class.medida--ativa]="selecionada() === r.def.chave" [attr.aria-pressed]="selecionada() === r.def.chave"
                (click)="escolhida.set(r.def.chave)">
                <span class="rotulo">{{ r.def.rotulo }}</span>
                <span class="valor">{{ fmt(r.atual) }}<small> {{ r.def.unidade }}</small></span>
                @if (r.diferenca !== null) {
                  <span class="dif" [class.dif--menos]="r.diferenca < 0" [class.dif--mais]="r.diferenca > 0">
                    {{ dif(r.diferenca, r.def.unidade) }}
                  </span>
                } @else {
                  <span class="dif">1ª medição</span>
                }
              </button>
            }
          </section>

          <div class="row g-3">
            <section class="col-12 col-lg-7" aria-labelledby="med-grafico-titulo">
              <div class="card border-0 shadow-sm rounded-4 h-100">
                <div class="card-body p-3 p-md-4">
                  <h2 id="med-grafico-titulo" class="h6 fw-bold mb-1">Evolução · {{ defSel().rotulo }}</h2>
                  @if (resumoSel(); as r) {
                    <p class="small text-muted mb-3">
                      @if (r.desde) { {{ dif(r.diferenca!, r.def.unidade) }} desde {{ longa(r.desde) }} } @else { Só uma medição até agora }
                    </p>
                  }
                  @if (pontos().length >= 2) {
                    <div class="grafico">
                      <canvas baseChart [data]="dados()" [options]="opcoes()" chartType="line" role="img"
                        [attr.aria-label]="'Gráfico de ' + defSel().rotulo + ' com ' + pontos().length + ' medições'"></canvas>
                    </div>
                  } @else {
                    <app-dieta-empty-state icone="bi-graph-down" titulo="Seu gráfico aparece aqui"
                      descricao="Com duas medições dessa medida você vê a curva." [compacto]="true" />
                  }
                </div>
              </div>
            </section>

            <section class="col-12 col-lg-5" aria-labelledby="med-hist-titulo">
              <div class="card border-0 shadow-sm rounded-4 h-100">
                <div class="card-body p-3 p-md-4">
                  <h2 id="med-hist-titulo" class="h6 fw-bold mb-3">
                    Histórico <span class="text-muted fw-semibold small">({{ registros().length }})</span>
                  </h2>
                  <ul class="list-unstyled mb-0 historico">
                    @for (r of registros(); track r.id) {
                      <li class="d-flex align-items-start gap-2 py-2">
                        <button type="button" class="flex-grow-1 border-0 bg-transparent text-start p-0 min-w-0 linha"
                          (click)="abrirEdicao(r)" [attr.aria-label]="'Editar medidas de ' + longa(r.data_medicao)">
                          <span class="d-block fw-semibold text-dark">{{ longa(r.data_medicao) }}</span>
                          <span class="chips">
                            @for (m of medidas; track m.chave) {
                              @if (r[m.chave] != null) {
                                <span class="chip">{{ m.rotulo }} <strong>{{ fmt(r[m.chave]!) }}</strong></span>
                              }
                            }
                          </span>
                          @if (r.observacao) {
                            <small class="d-block text-muted text-truncate mt-1">{{ r.observacao }}</small>
                          }
                        </button>
                        <button type="button" class="btn btn-light text-danger rounded-circle icone" [disabled]="excluindoId() === r.id"
                          (click)="confirmarExclusao(r)" [attr.aria-label]="'Excluir medidas de ' + longa(r.data_medicao)">
                          <i class="bi bi-trash3" aria-hidden="true"></i>
                        </button>
                      </li>
                    }
                  </ul>
                </div>
              </div>
            </section>
          </div>
        }
      }
      @case ('erro') {
        <div class="card border-0 shadow-sm rounded-4">
          <div class="card-body p-3 p-md-4">
            <app-dieta-secao-estado estado="erro" [mensagem]="historico().erro" (tentarNovamente)="recarregar()" />
          </div>
        </div>
      }
      @default {
        <div class="card border-0 shadow-sm rounded-4"><div class="card-body p-3 p-md-4"><app-dieta-secao-estado [linhas]="5" /></div></div>
      }
    }

    @if (painel(); as p) {
      <app-dieta-sheet [titulo]="p.modo === 'novo' ? 'Novas medidas' : 'Editar medidas'" (fechar)="painel.set(null)">
        <app-dieta-medidas-form [registro]="p.modo === 'editar' ? p.registro : null" [ultimos]="ultimos()"
          (salvo)="painel.set(null)" (cancelado)="painel.set(null)" />
      </app-dieta-sheet>
    }
  `,
  styles: `
    .resumo { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.5rem; }
    @media (min-width: 576px) { .resumo { grid-template-columns: repeat(4, 1fr); gap: 0.75rem; } }
    .medida { border-radius: 1rem; padding: 0.75rem; min-height: 88px; display: flex; flex-direction: column; gap: 0.1rem; outline: 2px solid transparent; }
    .medida--ativa { outline-color: var(--dieta-accent, #059669); background: #ecfdf5; }
    .rotulo { font-size: 0.75rem; font-weight: 700; color: #64748b; }
    .valor { font-size: 1.35rem; font-weight: 800; color: #0f172a; line-height: 1.2; }
    .valor small { font-size: 0.8rem; font-weight: 600; color: #64748b; }
    .dif { font-size: 0.75rem; font-weight: 700; color: #64748b; }
    .dif--menos { color: #047857; }
    .dif--mais { color: #b45309; }
    .grafico { position: relative; height: 220px; }
    @media (min-width: 992px) { .grafico { height: 260px; } }
    .historico li + li { border-top: 1px solid #f1f5f9; }
    .linha { min-height: 44px; }
    .chips { display: flex; flex-wrap: wrap; gap: 0.25rem; margin-top: 0.25rem; }
    .chip { font-size: 0.72rem; background: #f1f5f9; color: #475569; border-radius: 999px; padding: 0.1rem 0.5rem; }
    .chip strong { color: #0f172a; }
    .icone { width: 44px; height: 44px; flex: none; }
  `,
})
export class DietaMedidasPainelComponent implements OnInit {
  private readonly service = inject(DietaMedidasService);
  private readonly alerta = inject(AlertaService);

  protected readonly historico = this.service.historico.estado;
  protected readonly registros = computed(() => this.historico().dados ?? []);
  protected readonly resumo = computed(() => resumirMedidas(this.registros()));
  protected readonly ultimos = computed(() => ultimosValores(this.registros()));
  protected readonly medidas = MEDIDAS;

  protected readonly painel = signal<Painel | null>(null);
  protected readonly excluindoId = signal<string | null>(null);

  /** Medida no gráfico. Sem escolha, a primeira que já foi medida (normalmente cintura). */
  protected readonly escolhida = signal<ChaveMedida | null>(null);
  protected readonly selecionada = computed(() => this.chaveSel());

  protected readonly defSel = computed(() => defMedida(this.chaveSel()));
  protected readonly resumoSel = computed(() => this.resumo().find((r) => r.def.chave === this.chaveSel()) ?? null);
  protected readonly pontos = computed(() => pontosDaMedida(this.registros(), this.chaveSel()));

  protected readonly dados = computed<ChartData<'line', { x: number; y: number }[]>>(() => ({
    datasets: [
      {
        label: this.defSel().rotulo,
        data: this.pontos(),
        borderColor: corDoTema('--tema-dieta', '#059669'),
        backgroundColor: corDoTemaComAlfa('--tema-dieta-rgb', '5, 150, 105', 0.12),
        pointBackgroundColor: corDoTema('--tema-dieta', '#059669'),
        pointRadius: this.pontos().length > 40 ? 0 : 3,
        pointHoverRadius: 5,
        borderWidth: 2.5,
        tension: 0.3,
        fill: true,
      },
    ],
  }));

  protected readonly opcoes = computed<ChartConfiguration<'line'>['options']>(() => {
    const u = this.defSel().unidade;
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'nearest', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (i) => (i[0] ? fmtLonga.format(new Date(Number(i[0].parsed.x))) : ''),
            label: (i) => `${formatarMedida(Number(i.parsed.y))} ${u}`,
          },
        },
      },
      scales: {
        x: { type: 'linear', grid: { display: false }, ticks: { maxTicksLimit: 5, font: { size: 10 }, callback: (v) => fmtCurta.format(new Date(Number(v))) } },
        y: { grid: { color: '#f1f5f9' }, ticks: { font: { size: 10 }, callback: (v) => formatarMedida(Number(v)) }, grace: '5%' },
      },
    };
  });

  ngOnInit(): void {
    void this.service.historico.carregar();
  }

  private chaveSel(): ChaveMedida {
    return this.escolhida() ?? this.resumo()[0]?.def.chave ?? 'cintura_cm';
  }

  /** Aberto pelo botão do cabeçalho da página. */
  abrirNovo(): void {
    this.painel.set({ modo: 'novo' });
  }

  protected abrirEdicao(r: MedidaRegistro): void {
    this.painel.set({ modo: 'editar', registro: r });
  }

  protected recarregar(): void {
    void this.service.historico.carregar(true);
  }

  protected fmt = formatarMedida;
  protected dif = textoDiferenca;
  protected longa = (iso: string) => fmtLonga.format(dataDoIso(iso));

  protected confirmarExclusao(r: MedidaRegistro): void {
    this.alerta.confirmar('Excluir medidas', `Excluir as medidas de ${this.longa(r.data_medicao)}? Esta ação não pode ser desfeita.`, (ok) => {
      if (ok) void this.excluir(r);
    });
  }

  private async excluir(r: MedidaRegistro): Promise<void> {
    this.excluindoId.set(r.id);
    try {
      const res = await this.service.excluir(r.id);
      if (res.ok) this.alerta.sucesso('Medidas excluídas', 'A medição foi removida do histórico.');
      else this.alerta.erro('Não foi possível excluir', res.erro);
    } finally {
      this.excluindoId.set(null);
    }
  }
}
