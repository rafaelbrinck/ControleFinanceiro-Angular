/** Item de navegação do módulo Negócios. */
export interface NegociosLink {
  label: string;
  /** Rótulo curto para a barra de abas do celular. */
  labelCurto: string;
  path: string;
  icon: string;
  /** Prefixos de URL que também acendem este item (telas de formulário/detalhe). */
  ativoEm?: readonly string[];
  /** Sub-rotas que têm item próprio e por isso NÃO acendem este. */
  exceto?: readonly string[];
}

export interface NegociosGrupo {
  titulo: string | null;
  links: readonly NegociosLink[];
}

const INICIO: NegociosLink = { label: 'Início', labelCurto: 'Início', path: '/negocios', icon: 'bi-house' };
const ORCAMENTOS: NegociosLink = {
  label: 'Orçamentos',
  labelCurto: 'Orçamentos',
  path: '/negocios/orcamentos',
  icon: 'bi-journal-text',
  exceto: ['/negocios/orcamentos/novo'],
};
const NOVO_ORCAMENTO: NegociosLink = {
  label: 'Novo orçamento',
  labelCurto: 'Novo',
  path: '/negocios/orcamentos/novo',
  icon: 'bi-plus-circle',
};
const CLIENTES: NegociosLink = {
  label: 'Clientes',
  labelCurto: 'Clientes',
  path: '/negocios/clientes',
  icon: 'bi-people',
};
const PRODUTOS: NegociosLink = {
  label: 'Produtos',
  labelCurto: 'Produtos',
  path: '/negocios/produtos',
  icon: 'bi-box-seam',
};
const EXTRATO: NegociosLink = {
  label: 'Extrato',
  labelCurto: 'Extrato',
  path: '/negocios/extrato',
  icon: 'bi-arrow-left-right',
};
const CARTOES: NegociosLink = { label: 'Cartões', labelCurto: 'Cartões', path: '/negocios/cartoes', icon: 'bi-credit-card' };
const CATEGORIAS: NegociosLink = {
  label: 'Categorias',
  labelCurto: 'Categorias',
  path: '/negocios/categorias',
  icon: 'bi-tags',
};
const FORNECEDORES: NegociosLink = {
  label: 'Fornecedores',
  labelCurto: 'Fornecedores',
  path: '/negocios/fornecedores',
  icon: 'bi-buildings',
};

/** Menu lateral (computador), agrupado por assunto. */
export const GRUPOS_NEGOCIOS: readonly NegociosGrupo[] = [
  { titulo: null, links: [INICIO] },
  { titulo: 'Vendas', links: [ORCAMENTOS, NOVO_ORCAMENTO, CLIENTES, PRODUTOS] },
  { titulo: 'Financeiro', links: [EXTRATO, CARTOES, CATEGORIAS] },
  { titulo: 'Cadastros', links: [FORNECEDORES] },
];

/**
 * Abas do celular (a quinta é "Mais"). "Novo orçamento" acende a aba
 * Orçamentos para o usuário não se perder no fluxo de venda.
 */
export const ABAS_NEGOCIOS: readonly NegociosLink[] = [
  INICIO,
  { ...ORCAMENTOS, exceto: [] },
  EXTRATO,
  CLIENTES,
];

/** Remove query string e fragmento. */
export function caminhoDaUrl(url: string): string {
  return url.split(/[?#]/)[0]!.replace(/\/+$/, '') || '/';
}

/** O item está ativo na URL? Início só na raiz; os demais também em sub-rotas. */
export function linkAtivo(link: NegociosLink, url: string): boolean {
  const caminho = caminhoDaUrl(url);
  const bate = (p: string) => caminho === p || caminho.startsWith(`${p}/`);
  if (link.path === INICIO.path) return caminho === INICIO.path;
  if ((link.exceto ?? []).some(bate)) return false;
  return bate(link.path) || (link.ativoEm ?? []).some(bate);
}

/** Itens que ficam no "Mais" do celular: tudo que não virou aba. */
export function linksDoMais(): NegociosLink[] {
  const abas = new Set(ABAS_NEGOCIOS.map((a) => a.path));
  return GRUPOS_NEGOCIOS.flatMap((g) => g.links).filter((l) => !abas.has(l.path));
}
