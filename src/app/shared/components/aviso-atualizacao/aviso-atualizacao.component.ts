import { Component, effect, inject, signal } from '@angular/core';
import { AtualizacaoAppService } from '@app/core/services/atualizacao-app.service';

const DURACAO_MS = 3500;

/** Aviso discreto, que some sozinho, depois que o app foi atualizado. */
@Component({
  selector: 'app-aviso-atualizacao',
  standalone: true,
  template: `
    @if (visivel()) {
      <div class="aviso" role="status" aria-live="polite">
        <i class="bi bi-check-circle-fill" aria-hidden="true"></i>
        <span>App atualizado</span>
      </div>
    }
  `,
  styles: `
    .aviso {
      position: fixed;
      left: 50%;
      bottom: calc(env(safe-area-inset-bottom, 0px) + 84px);
      transform: translateX(-50%);
      z-index: 2000;
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.55rem 1rem;
      border-radius: 999px;
      background: #0f172a;
      color: #fff;
      font-size: 0.85rem;
      font-weight: 600;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.25);
      animation: entrar 0.25s ease-out;
      pointer-events: none;
    }
    .aviso i { color: #4ade80; }
    @keyframes entrar {
      from { opacity: 0; transform: translate(-50%, 8px); }
      to { opacity: 1; transform: translate(-50%, 0); }
    }
    @media (prefers-reduced-motion: reduce) {
      .aviso { animation: none; }
    }
  `,
})
export class AvisoAtualizacaoComponent {
  private readonly atualizacao = inject(AtualizacaoAppService);
  protected readonly visivel = signal(false);

  constructor() {
    effect((onCleanup) => {
      if (!this.atualizacao.atualizadoAgora()) return;
      this.visivel.set(true);
      const t = setTimeout(() => {
        this.visivel.set(false);
        this.atualizacao.atualizadoAgora.set(false);
      }, DURACAO_MS);
      onCleanup(() => clearTimeout(t));
    });
  }
}
