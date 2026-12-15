import { Component, input } from '@angular/core';

/** Estado vazio padrão do módulo Dieta. Ações opcionais via <ng-content>. */
@Component({
  selector: 'app-dieta-empty-state',
  standalone: true,
  template: `
    <div class="empty text-center" [class.empty--compacto]="compacto()">
      <span class="empty-icon" aria-hidden="true">
        <i [class]="'bi ' + icone()"></i>
      </span>
      <p class="fw-bold text-dark mb-1">{{ titulo() }}</p>
      @if (descricao()) {
        <p class="text-muted small mb-0 mx-auto empty-desc">{{ descricao() }}</p>
      }
      <div class="empty-actions mt-3">
        <ng-content />
      </div>
    </div>
  `,
  styles: `
    .empty {
      padding: 2rem 1rem;
      border: 2px dashed #e2e8f0;
      border-radius: 1rem;
      background: #fcfdfd;
    }
    .empty--compacto { padding: 1.25rem 1rem; }
    .empty-icon {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 1.5rem;
      margin-bottom: 0.75rem;
      background: #f1f5f9;
      color: #94a3b8;
    }
    .empty--compacto .empty-icon {
      width: 44px;
      height: 44px;
      font-size: 1.2rem;
      margin-bottom: 0.5rem;
    }
    .empty-desc { max-width: 30rem; }
    .empty-actions:empty { display: none; }
  `,
})
export class DietaEmptyStateComponent {
  readonly icone = input<string>('bi-inbox');
  readonly titulo = input.required<string>();
  readonly descricao = input<string>('');
  readonly compacto = input<boolean>(false);
}
