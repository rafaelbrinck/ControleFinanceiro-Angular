import { Routes } from '@angular/router';
import { LoginComponent } from './features/auth/pages/login/login.component';
import { ValidacaoGuard } from '@app/core/auth/guards/validacao.guard';
import { LoginGuard } from '@app/core/auth/guards/login.guard';
import { EmpresaGuard } from '@app/core/auth/guards/empresa.guard';
import { NEGOCIOS_FILHAS, NEGOCIOS_LEGADO } from '@app/features/negocios/negocios.routes';

export const routes: Routes = [
  { path: '', redirectTo: 'hub', pathMatch: 'full' },
  { path: 'login', component: LoginComponent, canActivate: [LoginGuard] },
  {
    // Destino do link "Esqueci minha senha" (sem guard: a sessão vem do próprio link).
    path: 'redefinir-senha',
    loadComponent: () =>
      import('./features/auth/pages/redefinir-senha/redefinir-senha.component').then((m) => m.RedefinirSenhaComponent),
  },

  {
    path: 'hub',
    canActivate: [ValidacaoGuard],
    loadComponent: () =>
      import('./features/hub/pages/hub/hub.component').then((m) => m.HubComponent),
  },

  {
    path: 'perfil',
    canActivate: [ValidacaoGuard],
    loadComponent: () =>
      import('./features/perfil/pages/perfil/perfil.component').then(
        (m) => m.PerfilComponent,
      ),
  },

  // --- Negócios (PJ: comercial + financeiro do negócio) ---
  {
    path: 'negocios',
    canActivate: [ValidacaoGuard, EmpresaGuard],
    loadComponent: () =>
      import('./features/negocios/layouts/negocios-layout.component').then(
        (m) => m.NegociosLayoutComponent,
      ),
    children: NEGOCIOS_FILHAS,
  },

  // --- Casa ---
  {
    path: 'contas-casa',
    canActivate: [ValidacaoGuard],
    loadComponent: () =>
      import('./features/contas-casa/layouts/casa-layout.component').then(
        (m) => m.CasaLayoutComponent,
      ),
    children: [
      {
        path: '',
        loadComponent: () =>
          import(
            './features/contas-casa/pages/dashboard/dashboard.component'
          ).then((m) => m.ContasCasaDashboardComponent),
      },
      {
        path: 'categorias',
        loadComponent: () =>
          import(
            './features/contas-casa/pages/categorias-familia/categorias-familia.component'
          ).then((m) => m.CategoriasFamiliaComponent),
      },
      {
        path: 'membros',
        loadComponent: () =>
          import(
            './features/contas-casa/pages/membros-familia/membros-familia.component'
          ).then((m) => m.MembrosFamiliaComponent),
      },
      {
        path: 'relatorios',
        loadComponent: () =>
          import(
            './features/contas-casa/pages/relatorios/relatorios.component'
          ).then((m) => m.RelatoriosComponent),
      },
      {
        path: 'compras',
        loadComponent: () =>
          import(
            './features/contas-casa/pages/lista-compras/lista-compras.component'
          ).then((m) => m.ListaComprasComponent),
      },
      {
        path: 'compras/nota',
        loadComponent: () =>
          import('./features/contas-casa/pages/ler-nota/ler-nota.component').then(
            (m) => m.LerNotaComponent,
          ),
      },
      {
        path: 'compras/notas',
        loadComponent: () =>
          import(
            './features/contas-casa/pages/notas-compras/notas-compras.component'
          ).then((m) => m.NotasComprasComponent),
      },
    ],
  },

  // --- Veículos ---
  {
    path: 'veiculos',
    canActivate: [ValidacaoGuard],
    loadComponent: () =>
      import('./features/veiculos/layouts/veiculos-layout.component').then(
        (m) => m.VeiculosLayoutComponent,
      ),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/veiculos/pages/inicio/inicio.component').then(
            (m) => m.VeiculosInicioComponent,
          ),
      },
      {
        path: 'historico',
        loadComponent: () =>
          import('./features/veiculos/pages/historico/historico.component').then(
            (m) => m.VeiculosHistoricoComponent,
          ),
      },
      {
        path: 'relatorios',
        loadComponent: () =>
          import('./features/veiculos/pages/relatorios/relatorios.component').then(
            (m) => m.VeiculosRelatoriosComponent,
          ),
      },
      {
        path: 'meus',
        loadComponent: () =>
          import('./features/veiculos/pages/meus/meus.component').then(
            (m) => m.VeiculosMeusComponent,
          ),
      },
      // Endereços antigos
      { path: 'abastecimentos', redirectTo: 'historico', pathMatch: 'full' },
      { path: 'manutencoes', redirectTo: 'historico', pathMatch: 'full' },
      { path: 'jornada', redirectTo: '/jornada', pathMatch: 'full' },
    ],
  },

  // --- Jornada (módulo isolado) ---
  {
    path: 'jornada',
    canActivate: [ValidacaoGuard],
    loadComponent: () =>
      import('./features/jornada/layouts/jornada-layout.component').then(
        (m) => m.JornadaLayoutComponent,
      ),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/jornada/pages/jornada/jornada.component').then(
            (m) => m.JornadaComponent,
          ),
      },
    ],
  },

  // --- Dieta (evolução física e gamificação) ---
  {
    path: 'dieta',
    canActivate: [ValidacaoGuard],
    loadComponent: () =>
      import('./features/dieta/layouts/dieta-layout.component').then(
        (m) => m.DietaLayoutComponent,
      ),
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/dieta/pages/inicio/dieta-inicio.component').then(
            (m) => m.DietaInicioComponent,
          ),
      },
      {
        path: 'peso',
        loadComponent: () =>
          import('./features/dieta/pages/peso/dieta-peso.component').then(
            (m) => m.DietaPesoComponent,
          ),
      },
      {
        path: 'exercicios',
        loadComponent: () =>
          import(
            './features/dieta/pages/exercicios/dieta-exercicios.component'
          ).then((m) => m.DietaExerciciosComponent),
      },
      {
        path: 'alimentacao',
        loadComponent: () =>
          import(
            './features/dieta/pages/alimentacao/dieta-alimentacao.component'
          ).then((m) => m.DietaAlimentacaoComponent),
      },
      {
        path: 'conquistas',
        loadComponent: () =>
          import(
            './features/dieta/pages/conquistas/dieta-conquistas.component'
          ).then((m) => m.DietaConquistasComponent),
      },
      {
        path: 'dupla',
        loadComponent: () =>
          import('./features/dieta/pages/dupla/dieta-dupla.component').then(
            (m) => m.DietaDuplaComponent,
          ),
      },
    ],
  },

  // --- Compatibilidade com URLs antigas ---
  ...NEGOCIOS_LEGADO,

  {
    path: '**',
    loadComponent: () =>
      import('./features/common/page-not-found/page-not-found.component').then(
        (m) => m.PageNotFoundComponent,
      ),
  },
];
