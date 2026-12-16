import { Component, input } from '@angular/core';

/** Cabeçalho padrão das telas da Casa. Botões de ação vão por <ng-content>. */
@Component({
  selector: 'app-casa-page-header',
  standalone: true,
  template: `
    <header class="d-flex flex-column flex-sm-row align-items-sm-end gap-3 mb-3 mb-md-4">
      <div class="d-flex align-items-center gap-3 me-auto min-w-0">
        <span class="icone" aria-hidden="true"><i [class]="'bi ' + icone()"></i></span>
        <div class="min-w-0">
          <h1 class="titulo fw-bolder text-dark mb-0">{{ titulo() }}</h1>
          @if (subtitulo()) {
            <p class="text-muted small mb-0">{{ subtitulo() }}</p>
          }
        </div>
      </div>
      <div class="acoes d-flex gap-2"><ng-content /></div>
    </header>
  `,
  styles: `
    .min-w-0 { min-width: 0; }
    .icone {
      width: 48px; height: 48px; flex-shrink: 0; border-radius: 1rem;
      display: inline-flex; align-items: center; justify-content: center; font-size: 1.35rem;
      background: var(--casa-accent-soft, #fce7f3); color: var(--casa-accent, #db2777);
    }
    .titulo { font-size: clamp(1.3rem, 4.5vw, 1.75rem); letter-spacing: -0.02em; }
    .acoes:empty { display: none !important; }
    @media (max-width: 575.98px) {
      .acoes { width: 100%; }
      .acoes ::ng-deep .btn { flex: 1; }
    }
  `,
})
export class CasaPageHeaderComponent {
  readonly titulo = input.required<string>();
  readonly subtitulo = input<string>('');
  readonly icone = input<string>('bi-house-heart');
}
