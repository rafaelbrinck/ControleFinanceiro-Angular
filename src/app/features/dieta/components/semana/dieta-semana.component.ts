import { Component, computed, input } from '@angular/core';

interface DiaSemana {
  iso: string;
  sigla: string;
  dia: number;
  hoje: boolean;
  ativo: boolean;
}

const SIGLAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

function toIsoLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Faixa da semana atual (segunda a domingo, horário local).
 * `diasAtivos` (yyyy-MM-dd) será alimentado pelos registros reais
 * nas próximas etapas; por enquanto nenhum dia é marcado.
 */
@Component({
  selector: 'app-dieta-semana',
  standalone: true,
  template: `
    <ol class="semana list-unstyled d-flex justify-content-between gap-1 mb-0">
      @for (d of dias(); track d.iso) {
        <li
          class="dia"
          [class.dia--hoje]="d.hoje"
          [class.dia--ativo]="d.ativo"
          [attr.aria-label]="d.sigla + ' ' + d.dia + (d.ativo ? ', ativo' : '') + (d.hoje ? ', hoje' : '')"
        >
          <span class="dia-sigla">{{ d.sigla }}</span>
          <span class="dia-marca">
            @if (d.ativo) {
              <i class="bi bi-check-lg" aria-hidden="true"></i>
            } @else {
              {{ d.dia }}
            }
          </span>
        </li>
      }
    </ol>
  `,
  styles: `
    .dia {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.35rem;
      min-width: 0;
    }
    .dia-sigla {
      font-size: 0.68rem;
      font-weight: 600;
      color: #94a3b8;
      text-transform: uppercase;
    }
    .dia-marca {
      width: 100%;
      max-width: 44px;
      aspect-ratio: 1;
      border-radius: 0.85rem;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 0.9rem;
      background: #f1f5f9;
      color: #64748b;
    }
    .dia--hoje .dia-sigla { color: var(--dieta-accent, #059669); }
    .dia--hoje .dia-marca {
      background: #fff;
      color: var(--dieta-accent-strong, #047857);
      box-shadow: inset 0 0 0 2px var(--dieta-accent, #059669);
    }
    .dia--ativo .dia-marca {
      background: var(--dieta-accent, #059669);
      color: #fff;
      box-shadow: none;
    }
  `,
})
export class DietaSemanaComponent {
  readonly diasAtivos = input<readonly string[]>([]);

  readonly dias = computed<DiaSemana[]>(() => {
    const ativos = new Set(this.diasAtivos());
    const hoje = new Date();
    const hojeIso = toIsoLocal(hoje);
    const offset = (hoje.getDay() + 6) % 7; // segunda = 0
    const segunda = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - offset);

    return SIGLAS.map((sigla, i) => {
      const d = new Date(segunda.getFullYear(), segunda.getMonth(), segunda.getDate() + i);
      const iso = toIsoLocal(d);
      return { iso, sigla, dia: d.getDate(), hoje: iso === hojeIso, ativo: ativos.has(iso) };
    });
  });
}
