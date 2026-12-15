import { Component, input, output, signal } from '@angular/core';
import { ResumoGamificacao, SecaoDados } from '@app/shared/models/dieta';
import { DietaEmptyStateComponent } from '../../empty-state/dieta-empty-state.component';
import { DietaIconeComponent } from '../../icone/dieta-icone.component';
import { DietaSecaoEstadoComponent } from '../../secao-estado/dieta-secao-estado.component';
import { formatarDataRelativa, formatarInteiro } from '../../../utils/dieta-datas';
import { REGRAS_XP, iconeOrigemXp } from '../../../utils/dieta-xp';

@Component({
  selector: 'app-dieta-nivel-card',
  standalone: true,
  imports: [DietaSecaoEstadoComponent, DietaEmptyStateComponent, DietaIconeComponent],
  host: { class: 'd-block h-100' },
  template: `
    <section class="card border-0 shadow-sm rounded-4 h-100" aria-labelledby="nivel-titulo">
      <div class="card-body p-3 p-md-4">
        <h2 id="nivel-titulo" class="h6 fw-bold mb-3">
          <i class="bi bi-stars text-xp me-1" aria-hidden="true"></i> Nível e experiência
        </h2>

        @switch (secao().estado) {
          @case ('pronto') {
            @let r = secao().dados!;
            @if (!r.niveisConfigurados) {
              <app-dieta-empty-state
                icone="bi-bar-chart-steps"
                titulo="Níveis ainda não configurados"
                descricao="Quando a tabela de níveis for preenchida, seu progresso aparece aqui."
                [compacto]="true"
              />
            } @else {
              @let p = r.progresso;
              <div class="d-flex align-items-center gap-3">
                <span class="nivel-icone" [class.nivel-icone--vazio]="!p.atual">
                  <app-dieta-icone [valor]="p.atual?.icone" padrao="bi-shield-fill" />
                </span>
                <div class="flex-grow-1 min-w-0">
                  @if (p.atual) {
                    <p class="text-muted small fw-semibold mb-0">Nível {{ p.atual.nivel }}</p>
                    <p class="nivel-nome fw-bolder text-dark mb-0 text-truncate">{{ p.atual.nome }}</p>
                  } @else {
                    <p class="text-muted small fw-semibold mb-0">Sem nível ainda</p>
                    <p class="nivel-nome fw-bolder text-dark mb-0">Rumo ao nível 1</p>
                  }
                </div>
                <div class="text-end">
                  <p class="xp-total fw-bolder mb-0">{{ fmt(p.xpTotal) }}</p>
                  <p class="text-muted small mb-0">XP total</p>
                </div>
              </div>

              <div class="mt-3">
                <div
                  class="xp-track"
                  role="progressbar"
                  [attr.aria-valuenow]="p.percentual"
                  aria-valuemin="0"
                  aria-valuemax="100"
                  aria-label="Progresso para o próximo nível"
                >
                  <div class="xp-fill" [style.width.%]="p.percentual"></div>
                </div>
                <p class="small text-muted mb-0 mt-2">
                  @if (p.proximo) {
                    Faltam <strong class="text-dark">{{ fmt(p.xpParaProximo!) }} XP</strong> para
                    <strong class="text-dark">{{ p.proximo.nome }}</strong> (nível {{ p.proximo.nivel }}).
                  } @else {
                    <i class="bi bi-patch-check-fill text-success me-1" aria-hidden="true"></i>
                    Você alcançou o nível máximo!
                  }
                </p>
              </div>
            }

            <div class="d-flex align-items-center justify-content-between mt-3 mb-2">
              <h3 class="sub-titulo mb-0">Últimos ganhos</h3>
              @if (r.xpSemana > 0) {
                <span class="xp-semana">+{{ fmt(r.xpSemana) }} XP nesta semana</span>
              }
            </div>
            @if (r.recentes.length) {
              <ul class="list-unstyled mb-0 d-flex flex-column gap-1">
                @for (l of r.recentes; track l.id) {
                  <li class="ganho d-flex align-items-center gap-2">
                    <i [class]="'bi ' + iconeOrigem(l.origem) + ' ganho-icone'" aria-hidden="true"></i>
                    <span class="flex-grow-1 text-truncate small">{{ l.descricao || 'XP recebido' }}</span>
                    <span class="small text-muted flex-shrink-0">{{ quando(l.created_at) }}</span>
                    <span class="ganho-pts flex-shrink-0">{{ l.pontos > 0 ? '+' : '' }}{{ l.pontos }}</span>
                  </li>
                }
              </ul>
            } @else {
              <p class="small text-muted mb-0">Registre uma pesagem ou um treino para ganhar seus primeiros XP.</p>
            }

            <button type="button" class="btn btn-link btn-sm p-0 mt-2 fw-semibold regras-btn"
                    [attr.aria-expanded]="mostrarRegras()" (click)="mostrarRegras.set(!mostrarRegras())">
              <i class="bi bi-info-circle me-1" aria-hidden="true"></i> Como ganhar XP
            </button>
            @if (mostrarRegras()) {
              <ul class="list-unstyled mb-0 mt-2 d-flex flex-column gap-2">
                @for (regra of regras; track regra.titulo) {
                  <li class="d-flex gap-2 small">
                    <i [class]="'bi ' + regra.icone + ' ganho-icone'" aria-hidden="true"></i>
                    <span><strong class="text-dark">{{ regra.titulo }}</strong> — <span class="text-muted">{{ regra.detalhe }}</span></span>
                  </li>
                }
              </ul>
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
    .min-w-0 { min-width: 0; }
    .text-xp { color: var(--dieta-xp, #7c3aed); }
    .nivel-icone {
      width: 56px; height: 56px; flex-shrink: 0;
      border-radius: 1rem;
      display: flex; align-items: center; justify-content: center;
      font-size: 1.6rem;
      background: var(--dieta-xp-soft, #ede9fe);
      color: var(--dieta-xp, #7c3aed);
    }
    .nivel-icone--vazio { background: #f1f5f9; color: #94a3b8; }
    .nivel-nome { font-size: 1.15rem; }
    .xp-total { font-size: 1.35rem; color: var(--dieta-xp, #7c3aed); line-height: 1.1; }
    .sub-titulo { font-size: 0.8rem; font-weight: 700; color: #475569; }
    .xp-semana { font-size: 0.75rem; font-weight: 700; color: var(--dieta-xp, #7c3aed); }
    .ganho { padding: 0.35rem 0.5rem; border-radius: 0.6rem; background: #faf5ff; }
    .ganho-icone { color: var(--dieta-xp, #7c3aed); }
    .ganho-pts { font-weight: 800; font-size: 0.85rem; color: var(--dieta-xp, #7c3aed); min-width: 2.5rem; text-align: right; }
    .regras-btn { color: var(--dieta-xp, #7c3aed); text-decoration: none; }
    .xp-track { height: 10px; border-radius: 999px; background: #f1f5f9; overflow: hidden; }
    .xp-fill {
      height: 100%; border-radius: inherit;
      background: linear-gradient(90deg, #a78bfa, #7c3aed);
      transition: width 0.8s cubic-bezier(0.16, 1, 0.3, 1);
    }
  `,
})
export class DietaNivelCardComponent {
  readonly secao = input.required<SecaoDados<ResumoGamificacao>>();
  readonly recarregar = output<void>();
  protected readonly fmt = formatarInteiro;
  protected readonly regras = REGRAS_XP;
  protected readonly iconeOrigem = iconeOrigemXp;
  protected readonly mostrarRegras = signal(false);
  protected readonly quando = (iso: string) => formatarDataRelativa(new Date(iso));
}
