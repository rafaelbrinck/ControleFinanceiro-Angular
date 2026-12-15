import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DietaConquistaDesbloqueada, SecaoDados } from '@app/shared/models/dieta';
import { formatarDataRelativa } from '../../../utils/dieta-datas';
import { DietaEmptyStateComponent } from '../../empty-state/dieta-empty-state.component';
import { DietaIconeComponent } from '../../icone/dieta-icone.component';
import { DietaSecaoEstadoComponent } from '../../secao-estado/dieta-secao-estado.component';

@Component({
  selector: 'app-dieta-conquistas-card',
  standalone: true,
  imports: [RouterLink, DietaSecaoEstadoComponent, DietaEmptyStateComponent, DietaIconeComponent],
  template: `
    <section class="card border-0 shadow-sm rounded-4" aria-labelledby="conq-titulo">
      <div class="card-body p-3 p-md-4">
        <div class="d-flex align-items-center justify-content-between mb-3">
          <h2 id="conq-titulo" class="h6 fw-bold mb-0">
            <i class="bi bi-trophy-fill text-ouro me-1" aria-hidden="true"></i> Conquistas recentes
          </h2>
          <a class="small fw-semibold text-decoration-none text-dieta" routerLink="/dieta/conquistas">
            Ver todas <i class="bi bi-chevron-right" aria-hidden="true"></i>
          </a>
        </div>

        @switch (secao().estado) {
          @case ('pronto') {
            @let lista = secao().dados!;
            @if (lista.length === 0) {
              <app-dieta-empty-state
                icone="bi-trophy"
                titulo="Nenhuma conquista desbloqueada"
                descricao="Conquistas são liberadas ao registrar pesagens, completar treinos e manter sequências de dias ativos."
                [compacto]="true"
              />
            } @else {
              <ul class="list-unstyled row g-2 mb-0">
                @for (c of lista; track c.id) {
                  <li class="col-12 col-md-4">
                    <div class="conquista d-flex align-items-center gap-3 h-100">
                      <span class="medalha"><app-dieta-icone [valor]="c.conquista?.icone" /></span>
                      <div class="min-w-0 flex-grow-1">
                        <p class="fw-bold text-dark mb-0 text-truncate">{{ c.conquista?.nome ?? 'Conquista' }}</p>
                        @if (c.conquista?.descricao) {
                          <p class="small text-muted mb-1 descricao">{{ c.conquista?.descricao }}</p>
                        }
                        <p class="small mb-0 d-flex flex-wrap gap-2 align-items-center">
                          <span class="text-muted"><i class="bi bi-calendar-event me-1" aria-hidden="true"></i>{{ data(c.desbloqueada_em) }}</span>
                          @if (c.conquista?.xp_recompensa) {
                            <span class="xp">+{{ c.conquista?.xp_recompensa }} XP</span>
                          }
                        </p>
                      </div>
                    </div>
                  </li>
                }
              </ul>
            }
          }
          @case ('erro') {
            <app-dieta-secao-estado estado="erro" [mensagem]="secao().erro" (tentarNovamente)="recarregar.emit()" />
          }
          @default {
            <app-dieta-secao-estado [linhas]="2" />
          }
        }
      </div>
    </section>
  `,
  styles: `
    .min-w-0 { min-width: 0; }
    .text-dieta { color: var(--dieta-accent, #059669); }
    .text-ouro { color: #ca8a04; }
    .conquista { padding: 0.75rem; border-radius: 1rem; background: #fefce8; }
    .medalha {
      width: 48px; height: 48px; flex-shrink: 0; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      font-size: 1.4rem; color: #a16207;
      background: radial-gradient(circle at 30% 30%, #fef08a, #facc15);
      box-shadow: 0 6px 14px rgba(202, 138, 4, 0.3);
    }
    .descricao { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .xp { font-weight: 700; color: var(--dieta-xp, #7c3aed); }
  `,
})
export class DietaConquistasCardComponent {
  readonly secao = input.required<SecaoDados<DietaConquistaDesbloqueada[]>>();
  readonly recarregar = output<void>();

  protected readonly data = (iso: string) => formatarDataRelativa(new Date(iso));
}
