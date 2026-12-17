import { Component, input, output } from '@angular/core';
import { Veiculo } from '@app/shared/models/veiculo';

/** Botões para trocar de veículo (só aparece com mais de um). */
@Component({
  selector: 'app-vei-seletor-veiculo',
  standalone: true,
  template: `
    @if (veiculos().length > 1) {
      <div class="veiculos" role="radiogroup" aria-label="Veículo">
        @for (v of veiculos(); track v.id) {
          <button type="button" class="veiculo" role="radio" [attr.aria-checked]="ativoId() === v.id"
            [class.veiculo--on]="ativoId() === v.id" (click)="trocar.emit(v.id)">
            <i class="bi bi-car-front" aria-hidden="true"></i>
            {{ v.nome }}
          </button>
        }
      </div>
    }
  `,
  styles: `
    .veiculos { display: flex; gap: 0.4rem; margin-bottom: 1rem; overflow-x: auto; scrollbar-width: none; }
    .veiculo {
      display: inline-flex; flex: none; align-items: center; gap: 0.4rem; min-height: 44px; padding: 0 1rem;
      border: 1px solid #e2e8f0; border-radius: 999px; background: #fff; font-weight: 600; color: #334155;
    }
    .veiculo--on {
      border-color: var(--vei-accent, #0284c7); background: var(--vei-accent-soft, #e0f2fe);
      color: var(--vei-accent-strong, #0369a1);
    }
  `,
})
export class VeiSeletorVeiculoComponent {
  readonly veiculos = input.required<readonly Veiculo[]>();
  readonly ativoId = input<number | null>(null);
  readonly trocar = output<number>();
}
