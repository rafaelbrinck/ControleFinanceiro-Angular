import { Component, computed, model } from '@angular/core';
import { MesRef, mesAtual, mesmoMes, rotuloMes, somarMes } from '../utils/negocios-inicio';

/** Seletor "‹ Dezembro de 2026 ›" com atalho para voltar ao mês atual. Use [(mes)]. */
@Component({
  selector: 'app-neg-seletor-mes',
  standalone: true,
  template: `
    <div class="seletor" role="group" aria-label="Mês">
      <button type="button" class="btn btn-light rounded-circle seta" (click)="mudar(-1)" aria-label="Mês anterior">
        <i class="bi bi-chevron-left" aria-hidden="true"></i>
      </button>
      <span class="fw-bold text-dark rotulo" aria-live="polite">{{ rotulo() }}</span>
      <button type="button" class="btn btn-light rounded-circle seta" (click)="mudar(1)" aria-label="Próximo mês">
        <i class="bi bi-chevron-right" aria-hidden="true"></i>
      </button>
      @if (!ehAtual()) {
        <button type="button" class="btn btn-sm btn-link fw-semibold text-decoration-none" (click)="mes.set(hoje())">Voltar para hoje</button>
      }
    </div>
  `,
  styles: `
    .seletor { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
    .rotulo { min-width: 9.5rem; text-align: center; }
    .seta {
      width: 40px; height: 40px; padding: 0; display: inline-flex; align-items: center; justify-content: center;
      background: #fff; border: 1px solid #e2e8f0;
    }
  `,
})
export class NegSeletorMesComponent {
  readonly mes = model<MesRef>(mesAtual());
  protected readonly rotulo = computed(() => rotuloMes(this.mes()));
  protected readonly ehAtual = computed(() => mesmoMes(this.mes(), mesAtual()));
  protected readonly hoje = mesAtual;

  protected mudar(delta: number): void {
    this.mes.update((m) => somarMes(m, delta));
  }
}
