import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ModuleSidebarService } from '@app/shared/services/module-sidebar.service';

interface ModuleNavLink {
  label: string;
  /** Rótulo curto para a barra inferior no mobile. */
  labelCurto: string;
  path: string;
  icon: string;
  exact?: boolean;
}

/**
 * Layout compartilhado do módulo Dieta.
 * Desktop: sidebar padrão dos módulos (_module-shell).
 * Mobile: barra superior compacta + navegação inferior por abas.
 */
@Component({
  selector: 'app-dieta-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './dieta-layout.component.html',
  styleUrl: './dieta-layout.component.scss',
})
export class DietaLayoutComponent {
  readonly sidebar = inject(ModuleSidebarService);
  readonly tituloModulo = 'Dieta';

  readonly links: ModuleNavLink[] = [
    {
      label: 'Início',
      labelCurto: 'Início',
      path: '/dieta',
      exact: true,
      icon: 'bi-house-heart',
    },
    {
      label: 'Meu Peso',
      labelCurto: 'Peso',
      path: '/dieta/peso',
      icon: 'bi-speedometer',
    },
    {
      label: 'Exercícios',
      labelCurto: 'Exercícios',
      path: '/dieta/exercicios',
      icon: 'bi-lightning-charge',
    },
    {
      label: 'Alimentação',
      labelCurto: 'Refeições',
      path: '/dieta/alimentacao',
      icon: 'bi-egg-fried',
    },
    {
      label: 'Conquistas',
      labelCurto: 'Conquistas',
      path: '/dieta/conquistas',
      icon: 'bi-trophy',
    },
    {
      label: 'Em dupla',
      labelCurto: 'Dupla',
      path: '/dieta/dupla',
      icon: 'bi-people-fill',
    },
  ];

  /** Barra inferior do celular comporta 5 abas; "Em dupla" fica acessível pelo card do Início. */
  readonly linksMobile = this.links.filter((l) => l.path !== '/dieta/dupla');
}
