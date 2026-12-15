import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ResumoAlimentacao, SecaoDados } from '@app/shared/models/dieta';
import { formatarInteiro } from '../../../utils/dieta-datas';
import { DietaSecaoEstadoComponent } from '../../secao-estado/dieta-secao-estado.component';

@Component({
  selector: 'app-dieta-alimentacao-card',
  standalone: true,
  imports: [RouterLink, DietaSecaoEstadoComponent],
  host: { class: 'd-block h-100' },
  template: `
    <section class="card border-0 shadow-sm rounded-4 h-100" aria-labelledby="alim-titulo">
      <div class="card-body p-3 p-md-4">
        <div class="d-flex align-items-center justify-content-between mb-3">
          <h2 id="alim-titulo" class="h6 fw-bold mb-0">
            <i class="bi bi-egg-fried text-ambar me-1" aria-hidden="true"></i> Alimentação hoje
          </h2>
          <a class="small fw-semibold text-decoration-none text-dieta" routerLink="/dieta/alimentacao">
            Ver dia <i class="bi bi-chevron-right" aria-hidden="true"></i>
          </a>
        </div>

        @switch (secao().estado) {
          @case ('pronto') {
            @let r = secao().dados!;
            <div class="d-flex align-items-end gap-2">
              <span class="kcal">{{ fmt(r.hoje.calorias) }}</span>
              <span class="text-muted fw-semibold pb-1">
                @if (r.metaCalorias) { de {{ fmt(r.metaCalorias) }} kcal } @else { kcal }
              </span>
            </div>
            @if (progresso(); as p) {
              <div class="trilha mt-2" role="progressbar" [attr.aria-valuenow]="p.pct" aria-valuemin="0"
                   aria-valuemax="100" aria-label="Calorias de hoje em relação à meta">
                <div class="trilha-fill" [class.trilha-fill--acima]="p.acima" [style.width.%]="p.largura"></div>
              </div>
            }
            <p class="small text-muted mb-3 mt-2">
              {{ r.hoje.itens }} {{ r.hoje.itens === 1 ? 'alimento registrado' : 'alimentos registrados' }} ·
              {{ r.diasRegistradosSemana }} {{ r.diasRegistradosSemana === 1 ? 'dia' : 'dias' }} com registro na semana
            </p>
            <a class="btn btn-sm btn-success rounded-pill px-3 fw-semibold" routerLink="/dieta/alimentacao" [queryParams]="{ acao: 'registrar' }">
              <i class="bi bi-plus-lg me-1" aria-hidden="true"></i> Registrar refeição
            </a>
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
    .text-ambar { color: #d97706; }
    .text-dieta { color: var(--dieta-accent, #059669); }
    .kcal { font-size: 1.9rem; font-weight: 800; line-height: 1; color: #0f172a; }
    .trilha { height: 10px; border-radius: 999px; background: #f1f5f9; overflow: hidden; }
    .trilha-fill { height: 100%; border-radius: inherit; background: linear-gradient(90deg, #fcd34d, #f59e0b); transition: width 0.8s cubic-bezier(0.16, 1, 0.3, 1); }
    .trilha-fill--acima { background: linear-gradient(90deg, #fb923c, #dc2626); }
  `,
})
export class DietaAlimentacaoCardComponent {
  readonly secao = input.required<SecaoDados<ResumoAlimentacao>>();
  readonly recarregar = output<void>();
  protected readonly fmt = formatarInteiro;

  protected readonly progresso = computed(() => {
    const r = this.secao().dados;
    if (!r?.metaCalorias) return null;
    const pct = Math.round((r.hoje.calorias / r.metaCalorias) * 100);
    return { pct, largura: Math.min(100, pct), acima: r.hoje.calorias > r.metaCalorias };
  });
}
