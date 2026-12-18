import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

/** Jornada tem uma tela só: barra no topo com volta ao Hub, sem menu lateral. */
@Component({
  selector: 'app-jornada-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink],
  template: `
    <div class="jor-shell">
      <header class="topo">
        <div class="limite d-flex align-items-center gap-2">
          <span class="marca" aria-hidden="true"><i class="bi bi-clock-history"></i></span>
          <span class="fw-bolder text-dark me-auto">Jornada</span>
          <a class="btn btn-light border-0 rounded-pill px-3 d-inline-flex align-items-center gap-1 text-secondary hub" routerLink="/hub" aria-label="Voltar ao Hub">
            <i class="bi bi-grid-1x2-fill" aria-hidden="true"></i>
            <span class="small fw-semibold">Hub</span>
          </a>
        </div>
      </header>
      <main class="limite conteudo">
        <router-outlet />
      </main>
    </div>
  `,
  styles: `
    :host { display: block; min-height: 100vh; background: #f8fafc; }
    .jor-shell { --jor: #ea580c; --jor-forte: #c2410c; --jor-suave: #fff7ed; }
    .topo {
      position: sticky; top: 0; z-index: 10; padding: env(safe-area-inset-top, 0px) 1rem 0;
      background: #fff; border-bottom: 1px solid #e2e8f0;
    }
    .topo > div { min-height: 56px; }
    .limite { max-width: 720px; margin: 0 auto; }
    .marca {
      display: grid; place-items: center; width: 32px; height: 32px; border-radius: 0.6rem;
      background: linear-gradient(135deg, #ea580c, #fb923c); color: #fff;
    }
    .hub { min-height: 44px; }
    .conteudo { padding: 1rem 1rem calc(2rem + env(safe-area-inset-bottom, 0px)); }
  `,
})
export class JornadaLayoutComponent {}
