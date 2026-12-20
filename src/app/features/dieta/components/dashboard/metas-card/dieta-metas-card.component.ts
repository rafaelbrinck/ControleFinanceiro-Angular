import { Component, computed, input, output } from '@angular/core';
import { DietaMeta, ProgressoMeta, SecaoDados } from '@app/shared/models/dieta';
import { formatarInteiro, formatarPeso } from '../../../utils/dieta-datas';
import { CODIGOS_META_SEMANAL, ProgressoPesoMeta, ehTipoMetaSemanal } from '../../../utils/dieta-metas';
import { DietaEmptyStateComponent } from '../../empty-state/dieta-empty-state.component';
import { DietaSecaoEstadoComponent } from '../../secao-estado/dieta-secao-estado.component';

@Component({
  selector: 'app-dieta-metas-card',
  standalone: true,
  imports: [DietaSecaoEstadoComponent, DietaEmptyStateComponent],
  host: { class: 'd-block h-100' },
  template: `
    <section class="card border-0 shadow-sm rounded-4 h-100" aria-labelledby="metas-titulo">
      <div class="card-body p-3 p-md-4">
        <div class="d-flex align-items-center justify-content-between gap-2 mb-3">
          <h2 id="metas-titulo" class="h6 fw-bold mb-0">
            <i class="bi bi-bullseye text-info-emphasis me-1" aria-hidden="true"></i> Minhas metas
          </h2>
          @if (secao().estado === 'pronto') {
            <div class="d-flex align-items-center gap-2">
              @if (progresso().length) {
                <span class="small text-muted fw-semibold d-none d-sm-inline">{{ concluidas() }}/{{ progresso().length }} da semana</span>
              }
              @if (podeCriar()) {
                <button type="button" class="btn btn-sm btn-outline-success rounded-pill fw-semibold px-3" (click)="novaMeta.emit()">
                  <i class="bi bi-plus-lg" aria-hidden="true"></i> Nova meta
                </button>
              }
            </div>
          }
        </div>

        <!-- Meta de peso -->
        @if (pesoMeta(); as pm) {
          <button type="button" class="peso-meta mb-3" (click)="editarPesoMeta.emit()" aria-label="Editar meta de peso">
            <i class="bi bi-flag-fill peso-meta-icone" aria-hidden="true"></i>
            <span class="flex-grow-1 text-start">
              <span class="d-block fw-semibold text-dark">Meta de peso: {{ kg(pm.meta) }} kg</span>
              <span class="d-block small" [class.text-success]="pm.atingida" [class.text-muted]="!pm.atingida">
                @if (pm.atingida) {
                  Meta atingida! 🎉
                } @else if (pm.restante === null) {
                  Registre uma pesagem para ver quanto falta.
                } @else {
                  Faltam {{ kg(abs(pm.restante)) }} kg para {{ pm.restante > 0 ? 'perder' : 'ganhar' }}
                }
              </span>
            </span>
            <i class="bi bi-pencil text-muted" aria-hidden="true"></i>
          </button>
        } @else if (pesoPronto()) {
          <button type="button" class="peso-meta peso-meta--vazia mb-3" (click)="editarPesoMeta.emit()">
            <i class="bi bi-flag peso-meta-icone" aria-hidden="true"></i>
            <span class="flex-grow-1 text-start fw-semibold">Definir meta de peso</span>
            <i class="bi bi-plus-lg" aria-hidden="true"></i>
          </button>
        }

        <!-- Meta diária de calorias -->
        @if (metaCalorias(); as kcal) {
          <button type="button" class="peso-meta peso-meta--kcal mb-3" (click)="editarMetaCalorias.emit()" aria-label="Editar meta de calorias">
            <i class="bi bi-fire peso-meta-icone kcal-icone" aria-hidden="true"></i>
            <span class="flex-grow-1 text-start">
              <span class="d-block fw-semibold text-dark">Meta diária: {{ fmt(kcal) }} kcal</span>
              <span class="d-block small text-muted">Acompanhe na aba Alimentação</span>
            </span>
            <i class="bi bi-pencil text-muted" aria-hidden="true"></i>
          </button>
        } @else if (caloriasPronto()) {
          <button type="button" class="peso-meta peso-meta--vazia peso-meta--kcal-vazia mb-3" (click)="editarMetaCalorias.emit()">
            <i class="bi bi-fire peso-meta-icone kcal-icone" aria-hidden="true"></i>
            <span class="flex-grow-1 text-start fw-semibold">Definir meta diária de calorias</span>
            <i class="bi bi-plus-lg" aria-hidden="true"></i>
          </button>
        }

        @switch (secao().estado) {
          @case ('pronto') {
            @if (progresso().length === 0) {
              <app-dieta-empty-state
                icone="bi-bullseye"
                titulo="Nenhuma meta semanal"
                descricao="Crie uma meta — como 150 minutos de exercício ou 4 treinos por semana — e acompanhe o progresso aqui."
                [compacto]="true"
              >
                <button type="button" class="btn btn-success rounded-pill px-4 fw-bold" (click)="novaMeta.emit()">
                  <i class="bi bi-plus-lg me-1" aria-hidden="true"></i> Criar meta semanal
                </button>
              </app-dieta-empty-state>
            } @else {
              <ul class="list-unstyled mb-0 d-flex flex-column gap-3">
                @for (p of progresso(); track p.meta.id) {
                  <li>
                    <div class="d-flex align-items-start justify-content-between gap-2 mb-1">
                      <span class="fw-semibold text-dark">{{ p.meta.titulo }}</span>
                      <span class="d-flex align-items-center gap-1 flex-shrink-0">
                        @if (p.concluida) {
                          <span class="status status--ok"><i class="bi bi-check-circle-fill" aria-hidden="true"></i> Concluída</span>
                        } @else if (p.atual !== null) {
                          <span class="status status--pendente">{{ p.percentual }}%</span>
                        }
                        <button type="button" class="btn btn-light editar" (click)="editarMeta.emit(p.meta)"
                                [attr.aria-label]="'Editar meta ' + p.meta.titulo">
                          <i class="bi bi-pencil" aria-hidden="true"></i>
                        </button>
                      </span>
                    </div>
                    @if (p.atual !== null) {
                      <div class="meta-track" role="progressbar" [attr.aria-valuenow]="p.percentual"
                           aria-valuemin="0" aria-valuemax="100" [attr.aria-label]="'Progresso da meta ' + p.meta.titulo">
                        <div class="meta-fill" [class.meta-fill--ok]="p.concluida" [style.width.%]="p.percentual"></div>
                      </div>
                      <p class="small text-muted mb-0 mt-1">{{ fmt(p.atual) }} de {{ fmt(p.meta.valor_alvo) }} {{ p.unidade }}</p>
                    } @else if (!p.suportada) {
                      <p class="small text-muted mb-0">Progresso automático indisponível para este tipo de meta.</p>
                    } @else {
                      <p class="small text-muted mb-0">Progresso indisponível enquanto os registros não carregam.</p>
                    }
                  </li>
                }
              </ul>
            }
          }
          @case ('erro') {
            <app-dieta-secao-estado estado="erro" [mensagem]="secao().erro" (tentarNovamente)="recarregar.emit()" />
          }
          @default {
            <app-dieta-secao-estado [linhas]="4" />
          }
        }
      </div>
    </section>
  `,
  styles: `
    .status { font-size: 0.75rem; font-weight: 700; padding: 0.1rem 0.55rem; border-radius: 999px; white-space: nowrap; }
    .status--ok { background: #d1fae5; color: #047857; }
    .status--pendente { background: #e0f2fe; color: #0369a1; }
    .editar { width: 32px; height: 32px; padding: 0; border-radius: 0.6rem; display: inline-flex; align-items: center; justify-content: center; }
    .meta-track { height: 8px; border-radius: 999px; background: #f1f5f9; overflow: hidden; }
    .meta-fill { height: 100%; border-radius: inherit; background: #0ea5e9; transition: width 0.8s cubic-bezier(0.16, 1, 0.3, 1); }
    .meta-fill--ok { background: #10b981; }
    .peso-meta {
      width: 100%; display: flex; align-items: center; gap: 0.75rem; min-height: 56px; padding: 0.6rem 0.9rem;
      border: 0; border-radius: 1rem; background: var(--area-fundo, #f0fdf4); text-align: left;
    }
    .peso-meta--vazia { background: transparent; border: 2px dashed var(--area-borda, #a7f3d0); color: var(--area-forte, #047857); }
    .peso-meta-icone { font-size: 1.15rem; color: var(--area, #059669); }
    .peso-meta--kcal { background: #fffbeb; }
    .peso-meta--kcal-vazia { background: transparent; border-color: #fde68a; color: #b45309; }
    .kcal-icone { color: #d97706; }
  `,
})
export class DietaMetasCardComponent {
  /** Estado da carga das metas (o progresso é calculado pelo pai). */
  readonly secao = input.required<SecaoDados<DietaMeta[]>>();
  readonly progresso = input.required<ProgressoMeta[]>();
  /** Meta de peso com a distância calculada; nula quando não definida. */
  readonly pesoMeta = input<ProgressoPesoMeta | null>(null);
  /** O resumo de peso carregou (só então dá para afirmar que não há meta de peso). */
  readonly pesoPronto = input(false);
  readonly recarregar = output<void>();
  readonly novaMeta = output<void>();
  readonly editarMeta = output<DietaMeta>();
  readonly editarPesoMeta = output<void>();
  /** Meta diária de calorias; nula quando não definida. */
  readonly metaCalorias = input<number | null>(null);
  /** O resumo de alimentação carregou (só então dá para afirmar que não há meta). */
  readonly caloriasPronto = input(false);
  readonly editarMetaCalorias = output<void>();

  protected readonly fmt = (n: number) => formatarInteiro(Number(n));
  protected readonly kg = formatarPeso;
  protected readonly abs = Math.abs;

  /** Ainda há algum tipo de meta semanal sem meta ativa. */
  protected readonly podeCriar = computed(() => {
    const ocupados = new Set(this.progresso().filter((p) => ehTipoMetaSemanal(p.meta.tipo)).map((p) => p.meta.tipo));
    return ocupados.size < CODIGOS_META_SEMANAL.length;
  });

  protected concluidas(): number {
    return this.progresso().filter((p) => p.concluida).length;
  }
}
