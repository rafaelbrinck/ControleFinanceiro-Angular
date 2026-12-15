import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NegociosLink, linkAtivo } from './negocios-nav';

/** Grade de atalhos do painel "Mais" (celular). */
@Component({
  selector: 'app-neg-menu-mais',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="grade">
      @for (link of links(); track link.path) {
        <a class="item" [class.active]="ativo(link)" [attr.aria-current]="ativo(link) ? 'page' : null" [routerLink]="link.path">
          <span class="icone" aria-hidden="true"><i [class]="'bi ' + link.icon"></i></span>
          <span>{{ link.label }}</span>
        </a>
      }
    </div>
    <a class="btn btn-light w-100 rounded-pill fw-semibold mt-3 hub" routerLink="/hub">
      <i class="bi bi-arrow-left me-1" aria-hidden="true"></i> Voltar ao Hub
    </a>
  `,
  styles: `
    .grade { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.6rem; }
    .item {
      display: flex; flex-direction: column; align-items: center; gap: 0.4rem; padding: 0.9rem 0.4rem;
      border-radius: 1rem; background: #f8fafc; color: #334155; font-size: 0.78rem; font-weight: 600;
      text-align: center; text-decoration: none;
    }
    .item.active { background: var(--neg-accent-soft, #e0e7ff); color: var(--neg-accent-strong, #4338ca); }
    .icone {
      width: 44px; height: 44px; border-radius: 0.9rem; display: grid; place-items: center;
      font-size: 1.25rem; color: var(--neg-accent, #4f46e5); background: #fff;
    }
    .hub { min-height: 44px; }
  `,
})
export class NegMenuMaisComponent {
  readonly links = input.required<readonly NegociosLink[]>();
  readonly url = input.required<string>();

  protected ativo(link: NegociosLink): boolean {
    return linkAtivo(link, this.url());
  }
}
