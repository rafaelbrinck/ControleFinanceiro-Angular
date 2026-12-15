import { Routes } from '@angular/router';

/**
 * Endereços do módulo Negócios (filhos de /negocios), em português e
 * agrupados por assunto. Os endereços antigos continuam funcionando:
 * redirecionam para os novos (links salvos, atalhos e o app instalado).
 */
export const NEGOCIOS_FILHAS: Routes = [
  { path: '', loadComponent: () => import('../dashboard/pages/home/home.component').then((m) => m.HomeComponent) },

  // Vendas
  { path: 'orcamentos', loadComponent: () => import('../orcamentos/pages/lista-orcamentos/lista-orcamentos.component').then((m) => m.ListaOrcamentosComponent) },
  { path: 'orcamentos/novo', loadComponent: () => import('../orcamentos/pages/orcamento/orcamento.component').then((m) => m.OrcamentoComponent) },
  { path: 'orcamentos/:id/recibo', loadComponent: () => import('../orcamentos/pages/recibo/recibo.component').then((m) => m.ReciboComponent) },
  { path: 'clientes', loadComponent: () => import('../clientes/pages/clientes/clientes.component').then((m) => m.ClientesComponent) },
  { path: 'clientes/novo', loadComponent: () => import('../clientes/components/form-cliente/form-cliente.component').then((m) => m.FormClienteComponent) },
  { path: 'clientes/:id/editar', loadComponent: () => import('../clientes/components/form-cliente/form-cliente.component').then((m) => m.FormClienteComponent) },
  { path: 'produtos', loadComponent: () => import('../produtos/pages/produtos/produtos.component').then((m) => m.ProdutosComponent) },
  { path: 'produtos/novo', loadComponent: () => import('../produtos/components/form-produto/form-produto.component').then((m) => m.FormProdutoComponent) },
  { path: 'produtos/:id/editar', loadComponent: () => import('../produtos/components/form-produto/form-produto.component').then((m) => m.FormProdutoComponent) },

  // Financeiro
  { path: 'extrato', loadComponent: () => import('../financeiro/components/tabela-financeiro/tabela-financeiro.component').then((m) => m.TabelaFinanceiroComponent) },
  { path: 'extrato/nova', loadComponent: () => import('../financeiro/components/formulario/formulario.component').then((m) => m.FormularioComponent) },
  { path: 'extrato/:id/editar', loadComponent: () => import('../financeiro/components/formulario/formulario.component').then((m) => m.FormularioComponent) },
  { path: 'cartoes', loadComponent: () => import('../cartao/cartao.component').then((m) => m.CartoesComponent) },
  { path: 'categorias', loadComponent: () => import('../financeiro/components/form-categoria/form-categoria.component').then((m) => m.FormCategoriaComponent) },

  // Cadastros
  { path: 'fornecedores', loadComponent: () => import('../fornecedores/pages/fornecedores/fornecedores.component').then((m) => m.FornecedoresComponent) },

  // Endereços antigos (dentro de /negocios)
  { path: 'lista-orcamentos', redirectTo: 'orcamentos', pathMatch: 'full' },
  { path: 'orcamento', redirectTo: 'orcamentos/novo', pathMatch: 'full' },
  { path: 'recibo/:id', redirectTo: 'orcamentos/:id/recibo', pathMatch: 'full' },
  { path: 'form-cliente', redirectTo: 'clientes/novo', pathMatch: 'full' },
  { path: 'form-cliente/:id', redirectTo: 'clientes/:id/editar', pathMatch: 'full' },
  { path: 'form-produto', redirectTo: 'produtos/novo', pathMatch: 'full' },
  { path: 'form-produto/:id', redirectTo: 'produtos/:id/editar', pathMatch: 'full' },
  { path: 'transacoes', redirectTo: 'extrato', pathMatch: 'full' },
  { path: 'novo', redirectTo: 'extrato/nova', pathMatch: 'full' },
  { path: 'edit/:id', redirectTo: 'extrato/:id/editar', pathMatch: 'full' },
  { path: 'form-categoria', redirectTo: 'categorias', pathMatch: 'full' },
];

/** Endereços ainda mais antigos, de antes do módulo existir (fora de /negocios). */
export const NEGOCIOS_LEGADO: Routes = [
  { path: 'inicio', redirectTo: '/negocios', pathMatch: 'full' },
  { path: 'financeiro', redirectTo: '/negocios', pathMatch: 'full' },
  { path: 'financeiro/transacoes', redirectTo: '/negocios/extrato', pathMatch: 'full' },
  { path: 'financeiro/novo', redirectTo: '/negocios/extrato/nova', pathMatch: 'full' },
  { path: 'financeiro/edit/:id', redirectTo: '/negocios/extrato/:id/editar', pathMatch: 'full' },
  { path: 'financeiro/form-categoria', redirectTo: '/negocios/categorias', pathMatch: 'full' },
  { path: 'financeiro/cartoes', redirectTo: '/negocios/cartoes', pathMatch: 'full' },
  { path: 'transacoes', redirectTo: '/negocios/extrato', pathMatch: 'full' },
  { path: 'novo', redirectTo: '/negocios/extrato/nova', pathMatch: 'full' },
  { path: 'edit/:id', redirectTo: '/negocios/extrato/:id/editar', pathMatch: 'full' },
  { path: 'form-categoria', redirectTo: '/negocios/categorias', pathMatch: 'full' },
  { path: 'cartoes', redirectTo: '/negocios/cartoes', pathMatch: 'full' },
  { path: 'produtos', redirectTo: '/negocios/produtos', pathMatch: 'full' },
  { path: 'form-produto', redirectTo: '/negocios/produtos/novo', pathMatch: 'full' },
  { path: 'form-produto/:id', redirectTo: '/negocios/produtos/:id/editar', pathMatch: 'full' },
  { path: 'clientes', redirectTo: '/negocios/clientes', pathMatch: 'full' },
  { path: 'form-cliente', redirectTo: '/negocios/clientes/novo', pathMatch: 'full' },
  { path: 'form-cliente/:id', redirectTo: '/negocios/clientes/:id/editar', pathMatch: 'full' },
  { path: 'orcamento', redirectTo: '/negocios/orcamentos/novo', pathMatch: 'full' },
  { path: 'lista-orcamentos', redirectTo: '/negocios/orcamentos', pathMatch: 'full' },
  { path: 'recibo/:id', redirectTo: '/negocios/orcamentos/:id/recibo', pathMatch: 'full' },
  { path: 'fornecedores', redirectTo: '/negocios/fornecedores', pathMatch: 'full' },
];
