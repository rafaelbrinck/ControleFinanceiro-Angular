import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { ModuleSidebarService } from '@app/shared/services/module-sidebar.service';
import { filter, map } from 'rxjs';
import { NegSheetComponent } from '../components/neg-sheet.component';
import { NegMenuMaisComponent } from './neg-menu-mais.component';
import { ABAS_NEGOCIOS, GRUPOS_NEGOCIOS, NegociosLink, linkAtivo, linksDoMais } from './negocios-nav';

/**
 * Layout do módulo Negócios.
 * Computador: menu lateral agrupado (Vendas, Financeiro, Cadastros).
 * Celular: barra superior compacta + abas embaixo, com "Mais" para o restante.
 */
@Component({
  selector: 'app-negocios-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, NegSheetComponent, NegMenuMaisComponent],
  templateUrl: './negocios-layout.component.html',
  styleUrl: './negocios-layout.component.scss',
})
export class NegociosLayoutComponent {
  private readonly router = inject(Router);
  readonly sidebar = inject(ModuleSidebarService);

  readonly grupos = GRUPOS_NEGOCIOS;
  readonly abas = ABAS_NEGOCIOS;
  readonly maisLinks = linksDoMais();

  readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => {
        this.maisAberto.set(false);
        return e.urlAfterRedirects;
      }),
    ),
    { initialValue: this.router.url },
  );

  readonly maisAberto = signal(false);
  /** A aba "Mais" acende quando a tela atual não tem aba própria. */
  readonly maisAtivo = computed(() => this.maisLinks.some((l) => linkAtivo(l, this.url())));

  ativo(link: NegociosLink): boolean {
    return linkAtivo(link, this.url());
  }
}
