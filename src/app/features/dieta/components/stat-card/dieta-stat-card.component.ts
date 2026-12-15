import { Component, input } from '@angular/core';

export type DietaTom = 'verde' | 'azul' | 'laranja' | 'roxo';

/**
 * Card de indicador. Quando `valor` é nulo, exibe estado vazio
 * ("—" + texto de apoio) em vez de qualquer número inventado.
 */
@Component({
  selector: 'app-dieta-stat-card',
  standalone: true,
  host: { class: 'd-block h-100' },
  template: `
    <div class="card border-0 shadow-sm rounded-4 h-100">
      <div class="card-body p-3 d-flex flex-column gap-2">
        <div class="d-flex align-items-center gap-2">
          <span class="stat-icon" [class]="'stat-icon stat-icon--' + tom()" aria-hidden="true">
            <i [class]="'bi ' + icone()"></i>
          </span>
          <span class="stat-label text-muted fw-semibold text-uppercase">{{ rotulo() }}</span>
        </div>
        @if (valor() !== null) {
          <span class="stat-value fw-bolder text-dark">{{ valor() }}</span>
        } @else {
          <span class="stat-value fw-bolder stat-value--vazio" aria-label="Sem dados">—</span>
        }
        <small class="text-muted">{{ detalhe() }}</small>
      </div>
    </div>
  `,
  styles: `
    .stat-icon {
      width: 34px;
      height: 34px;
      flex-shrink: 0;
      border-radius: 0.7rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .stat-icon--verde { background: #d1fae5; color: #059669; }
    .stat-icon--azul { background: #e0f2fe; color: #0284c7; }
    .stat-icon--laranja { background: #ffedd5; color: #ea580c; }
    .stat-icon--roxo { background: #ede9fe; color: #7c3aed; }
    .stat-label { font-size: 0.68rem; letter-spacing: 0.06em; }
    .stat-value { font-size: 1.6rem; line-height: 1.1; letter-spacing: -0.02em; }
    .stat-value--vazio { color: #cbd5e1; }
  `,
})
export class DietaStatCardComponent {
  readonly rotulo = input.required<string>();
  readonly icone = input.required<string>();
  readonly valor = input<string | null>(null);
  readonly detalhe = input<string>('Sem registros ainda');
  readonly tom = input<DietaTom>('verde');
}
