import { Component, input, output } from '@angular/core';

/**
 * Estados transitórios de uma seção: esqueleto de carregamento ou erro
 * com ação de tentar novamente. O conteúdo de sucesso fica no componente pai.
 */
@Component({
  selector: 'app-dieta-secao-estado',
  standalone: true,
  template: `
    @if (estado() === 'erro') {
      <div class="erro d-flex align-items-start gap-2" role="alert">
        <i class="bi bi-exclamation-triangle-fill mt-1" aria-hidden="true"></i>
        <div class="flex-grow-1">
          <p class="mb-2 small fw-semibold">{{ mensagem() || 'Não foi possível carregar esta seção.' }}</p>
          <button type="button" class="btn btn-sm btn-outline-danger rounded-pill px-3" (click)="tentarNovamente.emit()">
            <i class="bi bi-arrow-clockwise me-1" aria-hidden="true"></i> Tentar novamente
          </button>
        </div>
      </div>
    } @else {
      <div class="esqueleto" role="status" aria-live="polite">
        <span class="visually-hidden">Carregando…</span>
        @for (l of linhasArray(); track $index) {
          <span class="linha" [style.width.%]="l"></span>
        }
      </div>
    }
  `,
  styles: `
    .erro {
      padding: 0.85rem 1rem;
      border-radius: 0.85rem;
      background: #fef2f2;
      color: #b91c1c;
    }
    .esqueleto { display: flex; flex-direction: column; gap: 0.6rem; }
    .linha {
      display: block;
      height: 14px;
      border-radius: 999px;
      background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 37%, #f1f5f9 63%);
      background-size: 400% 100%;
      animation: brilho 1.4s ease infinite;
    }
    .linha:first-child { height: 28px; }
    @keyframes brilho {
      0% { background-position: 100% 50%; }
      100% { background-position: 0 50%; }
    }
    @media (prefers-reduced-motion: reduce) {
      .linha { animation: none; }
    }
  `,
})
export class DietaSecaoEstadoComponent {
  /** 'carregando' (padrão) ou 'erro'. */
  readonly estado = input<string>('carregando');
  readonly mensagem = input<string | null>(null);
  readonly linhas = input<number>(3);
  readonly tentarNovamente = output<void>();

  protected linhasArray(): number[] {
    const larguras = [45, 90, 70, 80, 60];
    return Array.from({ length: this.linhas() }, (_, i) => larguras[i % larguras.length]!);
  }
}
