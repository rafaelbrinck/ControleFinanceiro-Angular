import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ResumoPeso, SecaoDados } from '@app/shared/models/dieta';
import { formatarDataRelativa, formatarPeso } from '../../../utils/dieta-datas';
import { DietaEmptyStateComponent } from '../../empty-state/dieta-empty-state.component';
import { DietaSecaoEstadoComponent } from '../../secao-estado/dieta-secao-estado.component';

type Tendencia = 'boa' | 'atencao' | 'neutra';

@Component({
  selector: 'app-dieta-peso-card',
  standalone: true,
  imports: [RouterLink, DietaSecaoEstadoComponent, DietaEmptyStateComponent],
  host: { class: 'd-block h-100' },
  template: `
    <section class="card border-0 shadow-sm rounded-4 h-100" aria-labelledby="peso-card-titulo">
      <div class="card-body p-3 p-md-4 d-flex flex-column">
        <div class="d-flex align-items-center justify-content-between mb-3">
          <h2 id="peso-card-titulo" class="h6 fw-bold mb-0">
            <i class="bi bi-speedometer text-dieta me-1" aria-hidden="true"></i> Peso
          </h2>
          <a class="small fw-semibold text-decoration-none text-dieta" routerLink="/dieta/peso">
            Histórico <i class="bi bi-chevron-right" aria-hidden="true"></i>
          </a>
        </div>

        @switch (secao().estado) {
          @case ('pronto') {
            @let r = secao().dados!;
            @if (!r.atual) {
              <app-dieta-empty-state
                icone="bi-speedometer"
                titulo="Nenhuma pesagem ainda"
                descricao="Registre sua primeira pesagem para acompanhar sua evolução."
                [compacto]="true"
              >
                <a class="btn btn-sm btn-success rounded-pill px-3 fw-semibold" routerLink="/dieta/peso" [queryParams]="{ acao: 'registrar' }">
                  <i class="bi bi-plus-lg me-1" aria-hidden="true"></i> Registrar primeira pesagem
                </a>
              </app-dieta-empty-state>
            } @else {
              <div class="d-flex align-items-end justify-content-between gap-3">
                <div>
                  <p class="peso-valor fw-bolder text-dark mb-0">
                    {{ peso(r.atual.peso) }}<span class="peso-unidade"> kg</span>
                  </p>
                  <p class="small text-muted mb-0">
                    <i class="bi bi-calendar-check me-1" aria-hidden="true"></i>{{ data(r.atual.data) }}
                  </p>
                </div>
                @if (pontosGrafico(); as pontos) {
                  <svg class="sparkline" viewBox="0 0 100 36" preserveAspectRatio="none" role="img"
                       [attr.aria-label]="'Evolução das últimas ' + r.historicoRecente.length + ' pesagens'">
                    <polyline [attr.points]="pontos" fill="none" stroke-width="2.5"
                              stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
                  </svg>
                }
              </div>

              <div class="mt-3 pt-3 border-top d-flex flex-wrap align-items-center gap-2">
                @if (r.anterior && r.diferenca !== null) {
                  <span class="chip" [class]="'chip chip--' + tendencia()">
                    <i class="bi" [class]="iconeVariacao()" aria-hidden="true"></i>
                    {{ variacao() }}
                  </span>
                  <span class="small text-muted">
                    vs. {{ peso(r.anterior.peso) }} kg em {{ data(r.anterior.data).toLowerCase() }}
                  </span>
                } @else {
                  <span class="small text-muted">Registre outra pesagem para ver a variação.</span>
                }
              </div>
              @if (r.pesoMeta !== null) {
                <p class="small text-muted mb-0 mt-2">
                  <i class="bi bi-flag me-1" aria-hidden="true"></i>Meta: {{ peso(r.pesoMeta) }} kg
                </p>
              }
            }
          }
          @case ('erro') {
            <app-dieta-secao-estado estado="erro" [mensagem]="secao().erro" (tentarNovamente)="recarregar.emit()" />
          }
          @default {
            <app-dieta-secao-estado [linhas]="3" />
          }
        }
      </div>
    </section>
  `,
  styles: `
    .text-dieta { color: var(--dieta-accent, #059669); }
    .peso-valor { font-size: 2.1rem; line-height: 1; letter-spacing: -0.03em; }
    .peso-unidade { font-size: 1rem; font-weight: 600; color: #64748b; }
    .sparkline { width: 45%; max-width: 160px; height: 44px; flex-shrink: 0; }
    .sparkline polyline { stroke: var(--dieta-accent, #059669); }
    .chip {
      display: inline-flex; align-items: center; gap: 0.25rem;
      padding: 0.2rem 0.6rem; border-radius: 999px;
      font-size: 0.8rem; font-weight: 700;
    }
    .chip--boa { background: #d1fae5; color: #047857; }
    .chip--atencao { background: #ffedd5; color: #c2410c; }
    .chip--neutra { background: #e0f2fe; color: #0369a1; }
  `,
})
export class DietaPesoCardComponent {
  readonly secao = input.required<SecaoDados<ResumoPeso>>();
  readonly recarregar = output<void>();

  protected readonly peso = formatarPeso;
  protected readonly data = (d: Date) => formatarDataRelativa(d);

  private readonly dados = computed(() => this.secao().dados);

  /** Pontos da sparkline (só com 2+ medições). */
  protected readonly pontosGrafico = computed<string | null>(() => {
    const h = this.dados()?.historicoRecente ?? [];
    if (h.length < 2) return null;
    const pesos = h.map((p) => p.peso);
    const min = Math.min(...pesos);
    const max = Math.max(...pesos);
    const faixa = max - min || 1;
    return h
      .map((p, i) => {
        const x = (i / (h.length - 1)) * 100;
        const y = 32 - ((p.peso - min) / faixa) * 28;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  });

  /** Com meta de peso, a cor indica se a variação aproxima da meta. */
  protected readonly tendencia = computed<Tendencia>(() => {
    const r = this.dados();
    if (!r || r.diferenca === null || r.diferenca === 0 || r.pesoMeta === null || !r.anterior) return 'neutra';
    const distanciaAntes = Math.abs(r.anterior.peso - r.pesoMeta);
    const distanciaAgora = Math.abs(r.atual!.peso - r.pesoMeta);
    return distanciaAgora < distanciaAntes ? 'boa' : 'atencao';
  });

  protected readonly variacao = computed(() => {
    const d = this.dados()?.diferenca ?? 0;
    if (d === 0) return 'Estável';
    return `${d > 0 ? '+' : '−'}${formatarPeso(Math.abs(d))} kg`;
  });

  protected readonly iconeVariacao = computed(() => {
    const d = this.dados()?.diferenca ?? 0;
    return d > 0 ? 'bi bi-arrow-up-right' : d < 0 ? 'bi bi-arrow-down-right' : 'bi bi-dash';
  });
}
