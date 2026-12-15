import { AfterViewInit, Component, ElementRef, OnDestroy, input, output, viewChild } from '@angular/core';

/**
 * Painel do módulo Negócios: sobe de baixo no celular e vira janela
 * centralizada a partir de 576px. Renderize com @if no pai; o conteúdo
 * vai por <ng-content>. Substitui os modais do Bootstrap nas próximas fases.
 */
@Component({
  selector: 'app-neg-sheet',
  standalone: true,
  host: { '(document:keydown.escape)': 'fechar.emit()' },
  template: `
    <div class="backdrop" (click)="fechar.emit()" aria-hidden="true"></div>
    <div #painel class="painel card border-0 shadow-lg" role="dialog" aria-modal="true" [attr.aria-labelledby]="idTitulo" tabindex="-1">
      <span class="alca d-sm-none" aria-hidden="true"></span>
      <div class="d-flex align-items-center justify-content-between px-3 pt-2 pt-sm-3 pb-2">
        <h2 [id]="idTitulo" class="h5 fw-bold mb-0">{{ titulo() }}</h2>
        <button type="button" class="btn btn-light rounded-circle fechar" (click)="fechar.emit()" aria-label="Fechar">
          <i class="bi bi-x-lg" aria-hidden="true"></i>
        </button>
      </div>
      <div class="px-3 pb-3 corpo"><ng-content /></div>
    </div>
  `,
  styles: `
    .backdrop { position: fixed; inset: 0; z-index: 1040; background: rgba(15, 23, 42, 0.45); animation: aparecer 0.2s ease; }
    .painel {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 1050;
      max-height: min(92vh, 760px); display: flex; flex-direction: column;
      border-radius: 1.35rem 1.35rem 0 0 !important;
      padding-bottom: env(safe-area-inset-bottom, 0px);
      animation: subir 0.22s ease; outline: none;
    }
    .alca { display: block; width: 40px; height: 5px; margin: 0.6rem auto 0; border-radius: 999px; background: #e2e8f0; }
    .corpo { overflow-y: auto; overscroll-behavior: contain; }
    .fechar { width: 40px; height: 40px; padding: 0; display: inline-flex; align-items: center; justify-content: center; }
    @media (min-width: 576px) {
      .painel {
        top: 50%; left: 50%; right: auto; bottom: auto; transform: translate(-50%, -50%);
        width: min(var(--neg-sheet-largura, 480px), calc(100vw - 1.5rem)); max-height: calc(100vh - 2rem);
        border-radius: 1.1rem !important; padding-bottom: 0; animation: aparecer 0.2s ease;
      }
    }
    @keyframes aparecer { from { opacity: 0; } to { opacity: 1; } }
    @keyframes subir { from { transform: translateY(16px); opacity: 0.6; } to { transform: translateY(0); opacity: 1; } }
    @media (prefers-reduced-motion: reduce) { .backdrop, .painel { animation: none; } }
  `,
})
export class NegSheetComponent implements AfterViewInit, OnDestroy {
  private static contador = 0;

  readonly titulo = input.required<string>();
  readonly fechar = output<void>();

  protected readonly idTitulo = `neg-sheet-titulo-${++NegSheetComponent.contador}`;
  private readonly painel = viewChild.required<ElementRef<HTMLElement>>('painel');
  private focoAnterior: HTMLElement | null = null;

  ngAfterViewInit(): void {
    this.focoAnterior = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    const primeiro = this.painel().nativeElement.querySelector<HTMLElement>('input, select, textarea');
    (primeiro ?? this.painel().nativeElement).focus();
  }

  ngOnDestroy(): void {
    document.body.style.overflow = '';
    this.focoAnterior?.focus?.();
  }
}
