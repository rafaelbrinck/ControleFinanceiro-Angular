import { Component, input } from '@angular/core';

/** Cabeçalho padrão das páginas do módulo Dieta. Ações via <ng-content>. */
@Component({
  selector: 'app-dieta-page-header',
  standalone: true,
  template: `
    <header class="d-flex flex-column flex-sm-row align-items-sm-end gap-3 mb-3 mb-md-4">
      <div class="d-flex align-items-center gap-3 me-auto min-w-0">
        <span class="page-icon" aria-hidden="true">
          <i class="bi" [class]="'bi ' + icone()"></i>
        </span>
        <div class="min-w-0">
          <h1 class="page-title fw-bolder text-dark mb-0">{{ titulo() }}</h1>
          @if (subtitulo()) {
            <p class="text-muted small mb-0">{{ subtitulo() }}</p>
          }
        </div>
      </div>
      <div class="page-actions">
        <ng-content />
      </div>
    </header>
  `,
  styles: `
    .min-w-0 { min-width: 0; }
    .page-icon {
      width: 48px;
      height: 48px;
      flex-shrink: 0;
      border-radius: 1rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 1.35rem;
      background: var(--dieta-accent-soft, #d1fae5);
      color: var(--dieta-accent, #059669);
    }
    .page-title {
      font-size: clamp(1.3rem, 4.5vw, 1.75rem);
      letter-spacing: -0.02em;
    }
    .page-actions ::ng-deep .btn-dieta {
      --bs-btn-bg: var(--dieta-accent);
      --bs-btn-border-color: var(--dieta-accent);
      --bs-btn-color: #fff;
      --bs-btn-hover-bg: var(--dieta-accent-strong);
      --bs-btn-hover-border-color: var(--dieta-accent-strong);
      --bs-btn-hover-color: #fff;
      --bs-btn-disabled-bg: var(--dieta-accent);
      --bs-btn-disabled-border-color: var(--dieta-accent);
      --bs-btn-disabled-color: #fff;
      min-height: 44px;
    }
    .page-actions:empty { display: none; }
    @media (max-width: 575.98px) {
      .page-actions { width: 100%; }
      .page-actions ::ng-deep .btn { width: 100%; }
    }
  `,
})
export class DietaPageHeaderComponent {
  readonly titulo = input.required<string>();
  readonly subtitulo = input<string>('');
  readonly icone = input<string>('bi-heart-pulse');
}
