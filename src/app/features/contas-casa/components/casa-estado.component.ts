import { Component, input, output } from '@angular/core';

export type CasaEstado = 'carregando' | 'erro' | 'vazio';

/**
 * Estados que não são "conteúdo pronto": esqueleto de carregamento,
 * erro com "Tentar novamente" e lista vazia (ação opcional via <ng-content>).
 */
@Component({
  selector: 'app-casa-estado',
  standalone: true,
  template: `
    @switch (estado()) {
      @case ('erro') {
        <div class="erro d-flex align-items-start gap-2" role="alert">
          <i class="bi bi-exclamation-triangle-fill mt-1" aria-hidden="true"></i>
          <div class="flex-grow-1">
            <p class="mb-2 small fw-semibold">{{ mensagem() || 'Não foi possível carregar os dados.' }}</p>
            <button type="button" class="btn btn-sm btn-outline-danger rounded-pill px-3" (click)="tentarNovamente.emit()">
              <i class="bi bi-arrow-clockwise me-1" aria-hidden="true"></i> Tentar novamente
            </button>
          </div>
        </div>
      }
      @case ('vazio') {
        <div class="vazio text-center">
          <span class="vazio-icone" aria-hidden="true"><i [class]="'bi ' + icone()"></i></span>
          <p class="fw-bold text-dark mb-1">{{ titulo() }}</p>
          @if (mensagem()) {
            <p class="text-muted small mb-0 mx-auto vazio-texto">{{ mensagem() }}</p>
          }
          <div class="vazio-acoes mt-3"><ng-content /></div>
        </div>
      }
      @default {
        <div class="esqueleto" role="status" aria-live="polite">
          <span class="visually-hidden">Carregando…</span>
          @for (l of larguras(); track $index) {
            <span class="linha" [style.width.%]="l"></span>
          }
        </div>
      }
    }
  `,
  styles: `
    .erro { padding: 0.85rem 1rem; border-radius: 0.85rem; background: #fef2f2; color: #b91c1c; }
    .vazio { padding: 2rem 1rem; border: 2px dashed #e2e8f0; border-radius: 1rem; background: #fcfcfe; }
    .vazio-icone {
      width: 56px; height: 56px; border-radius: 50%; margin-bottom: 0.75rem; font-size: 1.5rem;
      display: inline-flex; align-items: center; justify-content: center;
      background: var(--casa-accent-soft, #fce7f3); color: var(--casa-accent, #db2777);
    }
    .vazio-texto { max-width: 30rem; }
    .vazio-acoes:empty { display: none; }
    .esqueleto { display: flex; flex-direction: column; gap: 0.6rem; }
    .linha {
      display: block; height: 14px; border-radius: 999px;
      background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 37%, #f1f5f9 63%);
      background-size: 400% 100%; animation: brilho 1.4s ease infinite;
    }
    .linha:first-child { height: 28px; }
    @keyframes brilho { 0% { background-position: 100% 50%; } 100% { background-position: 0 50%; } }
    @media (prefers-reduced-motion: reduce) { .linha { animation: none; } }
  `,
})
export class CasaEstadoComponent {
  readonly estado = input<CasaEstado>('carregando');
  /** Erro: texto do erro. Vazio: texto de apoio. */
  readonly mensagem = input<string | null>(null);
  readonly titulo = input<string>('Nada por aqui ainda');
  readonly icone = input<string>('bi-inbox');
  readonly linhas = input<number>(3);
  readonly tentarNovamente = output<void>();

  protected larguras(): number[] {
    const base = [45, 90, 70, 80, 60];
    return Array.from({ length: this.linhas() }, (_, i) => base[i % base.length]!);
  }
}
