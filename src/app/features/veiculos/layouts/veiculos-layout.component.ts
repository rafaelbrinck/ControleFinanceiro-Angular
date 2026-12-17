import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { ModuleSidebarService } from '@app/shared/services/module-sidebar.service';
import { filter, map } from 'rxjs';
import { ABAS_VEICULOS, GRUPOS_VEICULOS, VeiLink, linkAtivo } from './vei-nav';

/**
 * Layout do módulo Veículos.
 * Computador: menu lateral agrupado (Gastos, Cadastro).
 * Celular: barra superior compacta + quatro abas embaixo.
 */
@Component({
  selector: 'app-veiculos-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink],
  templateUrl: './veiculos-layout.component.html',
  styleUrl: './veiculos-layout.component.scss',
})
export class VeiculosLayoutComponent {
  private readonly router = inject(Router);
  readonly sidebar = inject(ModuleSidebarService);

  readonly grupos = GRUPOS_VEICULOS;
  readonly abas = ABAS_VEICULOS;

  readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  ativo(link: VeiLink): boolean {
    return linkAtivo(link, this.url());
  }
}
