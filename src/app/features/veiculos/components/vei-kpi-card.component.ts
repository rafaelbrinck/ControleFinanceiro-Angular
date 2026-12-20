import { Component, input } from '@angular/core';

export type VeiTom = 'azul' | 'verde' | 'vermelho' | 'laranja';

/** Card de número de Veículos. Com `valor` nulo mostra "—" em vez de inventar um número. */
@Component({
  selector: 'app-vei-kpi-card',
  standalone: true,
  host: { class: 'd-block h-100' },
  template: `
    <div [class]="'kpi h-100 kpi--' + tom()">
      <div class="d-flex align-items-center gap-2">
        <span class="kpi-icone" aria-hidden="true"><i [class]="'bi ' + icone()"></i></span>
        <span class="kpi-rotulo">{{ rotulo() }}</span>
      </div>
      @if (valor() !== null) {
        <span class="kpi-valor">{{ valor() }}</span>
      } @else {
        <span class="kpi-valor kpi-valor--vazio" aria-label="Sem dados">—</span>
      }
      @if (detalhe()) {
        <small class="text-muted">{{ detalhe() }}</small>
      }
    </div>
  `,
  styles: `
    .kpi {
      --cor: var(--area, #0284c7); --fundo: var(--area-suave, #e0f2fe);
      display: flex; flex-direction: column; gap: 0.5rem; padding: 1rem; border-radius: 1.1rem; background: #fff;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05), 0 6px 18px rgba(15, 23, 42, 0.05);
    }
    .kpi--verde { --cor: #059669; --fundo: #d1fae5; }
    .kpi--vermelho { --cor: #dc2626; --fundo: #fee2e2; }
    .kpi--laranja { --cor: #ea580c; --fundo: #ffedd5; }
    /* "azul" é o tom padrão dos Veículos: usa a cor da área (.kpi acima). */
    .kpi-icone {
      width: 32px; height: 32px; flex-shrink: 0; border-radius: 0.65rem;
      display: inline-flex; align-items: center; justify-content: center; color: var(--cor); background: var(--fundo);
    }
    .kpi-rotulo { font-size: 0.72rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: #64748b; }
    .kpi-valor { font-size: 1.45rem; font-weight: 800; line-height: 1.1; letter-spacing: -0.02em; color: #0f172a; }
    .kpi-valor--vazio { color: #cbd5e1; }
  `,
})
export class VeiKpiCardComponent {
  readonly rotulo = input.required<string>();
  readonly icone = input.required<string>();
  readonly valor = input<string | null>(null);
  readonly detalhe = input<string>('');
  readonly tom = input<VeiTom>('azul');
}
