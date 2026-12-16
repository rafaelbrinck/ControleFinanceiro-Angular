import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { ModuleSidebarService } from '@app/shared/services/module-sidebar.service';
import { filter, map } from 'rxjs';
import { CasaSheetComponent } from '../components/casa-sheet.component';
import { CasaMenuMaisComponent } from './casa-menu-mais.component';
import { ABAS_CASA, CasaLink, GRUPOS_CASA, linkAtivo, linksDoMais } from './casa-nav';

/**
 * Layout do módulo Casa.
 * Computador: menu lateral agrupado (Contas, Mercado, Família).
 * Celular: barra superior compacta + abas embaixo, com "Mais" para o restante.
 */
@Component({
  selector: 'app-casa-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, CasaSheetComponent, CasaMenuMaisComponent],
  templateUrl: './casa-layout.component.html',
  styleUrl: './casa-layout.component.scss',
})
export class CasaLayoutComponent {
  private readonly router = inject(Router);
  readonly sidebar = inject(ModuleSidebarService);

  readonly grupos = GRUPOS_CASA;
  readonly abas = ABAS_CASA;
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

  ativo(link: CasaLink): boolean {
    return linkAtivo(link, this.url());
  }
}
