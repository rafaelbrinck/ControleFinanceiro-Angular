import { Component, computed, input } from '@angular/core';

/**
 * Renderiza o ícone vindo do banco (dieta_niveis.icone / dieta_conquistas.icone).
 * Aceita classe do Bootstrap Icons ("bi-trophy" ou "bi bi-trophy") ou um emoji/texto curto.
 * Sem valor válido, usa o ícone padrão.
 */
@Component({
  selector: 'app-dieta-icone',
  standalone: true,
  template: `
    @if (classeBi(); as classe) {
      <i [class]="'bi ' + classe" aria-hidden="true"></i>
    } @else {
      <span aria-hidden="true">{{ texto() }}</span>
    }
  `,
})
export class DietaIconeComponent {
  readonly valor = input<string | null | undefined>(null);
  readonly padrao = input<string>('bi-trophy-fill');

  protected readonly classeBi = computed<string | null>(() => {
    const v = this.valor()?.trim();
    if (!v) return this.padrao();
    const bi = v.split(/\s+/).find((c) => /^bi-[a-z0-9-]+$/.test(c));
    if (bi) return bi;
    return [...v].length <= 4 ? null : this.padrao();
  });

  protected readonly texto = computed(() => this.valor()?.trim() ?? '');
}
