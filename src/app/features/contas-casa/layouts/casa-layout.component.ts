import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ModuleSidebarService } from '@app/shared/services/module-sidebar.service';

interface ModuleNavLink {
  label: string;
  path: string;
  icon: string;
  exact?: boolean;
}

@Component({
  selector: 'app-casa-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './casa-layout.component.html',
  styleUrl: './casa-layout.component.scss',
})
export class CasaLayoutComponent {
  readonly sidebar = inject(ModuleSidebarService);
  readonly tituloModulo = 'Casa';

  readonly links: ModuleNavLink[] = [
    {
      label: 'Dashboard',
      path: '/contas-casa',
      exact: true,
      icon: 'bi-house-door',
    },
    {
      label: 'Compras',
      path: '/contas-casa/compras',
      icon: 'bi-cart3',
    },
    {
      label: 'Membros',
      path: '/contas-casa/membros',
      exact: true,
      icon: 'bi-people',
    },
    {
      label: 'Categorias',
      path: '/contas-casa/categorias',
      exact: true,
      icon: 'bi-tags',
    },
    {
      label: 'Relatórios',
      path: '/contas-casa/relatorios',
      exact: true,
      icon: 'bi-bar-chart',
    },
  ];
}
