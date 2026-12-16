/** Item de navegação do módulo Casa. */
export interface CasaLink {
  label: string;
  /** Rótulo curto para a barra de abas do celular. */
  labelCurto: string;
  path: string;
  icon: string;
  /** Prefixos de URL que também acendem este item. */
  ativoEm?: readonly string[];
  /** Sub-rotas que têm item próprio e por isso NÃO acendem este. */
  exceto?: readonly string[];
}

export interface CasaGrupo {
  titulo: string | null;
  links: readonly CasaLink[];
}

const INICIO: CasaLink = { label: 'Início', labelCurto: 'Início', path: '/contas-casa', icon: 'bi-house' };
const RELATORIOS: CasaLink = {
  label: 'Relatórios',
  labelCurto: 'Relatórios',
  path: '/contas-casa/relatorios',
  icon: 'bi-bar-chart',
};
const COMPRAS: CasaLink = {
  label: 'Lista de compras',
  labelCurto: 'Compras',
  path: '/contas-casa/compras',
  icon: 'bi-cart3',
  exceto: ['/contas-casa/compras/notas'],
};
const NOTAS: CasaLink = {
  label: 'Notas de compra',
  labelCurto: 'Notas',
  path: '/contas-casa/compras/notas',
  icon: 'bi-receipt',
};
const MEMBROS: CasaLink = { label: 'Membros', labelCurto: 'Membros', path: '/contas-casa/membros', icon: 'bi-people' };
const CATEGORIAS: CasaLink = {
  label: 'Categorias',
  labelCurto: 'Categorias',
  path: '/contas-casa/categorias',
  icon: 'bi-tags',
};

/** Menu lateral (computador), agrupado por assunto. */
export const GRUPOS_CASA: readonly CasaGrupo[] = [
  { titulo: null, links: [INICIO] },
  { titulo: 'Contas', links: [RELATORIOS] },
  { titulo: 'Mercado', links: [COMPRAS, NOTAS] },
  { titulo: 'Família', links: [MEMBROS, CATEGORIAS] },
];

/** Abas do celular (a quarta é "Mais"). */
export const ABAS_CASA: readonly CasaLink[] = [INICIO, COMPRAS, RELATORIOS];

/** Remove query string, fragmento e barra final. */
export function caminhoDaUrl(url: string): string {
  return url.split(/[?#]/)[0]!.replace(/\/+$/, '') || '/';
}

/** O item está ativo na URL? Início só na raiz; os demais também em sub-rotas. */
export function linkAtivo(link: CasaLink, url: string): boolean {
  const caminho = caminhoDaUrl(url);
  const bate = (p: string) => caminho === p || caminho.startsWith(`${p}/`);
  if (link.path === INICIO.path) return caminho === INICIO.path;
  if ((link.exceto ?? []).some(bate)) return false;
  return bate(link.path) || (link.ativoEm ?? []).some(bate);
}

/** Itens que ficam no "Mais" do celular: tudo que não virou aba. */
export function linksDoMais(): CasaLink[] {
  const abas = new Set(ABAS_CASA.map((a) => a.path));
  return GRUPOS_CASA.flatMap((g) => g.links).filter((l) => !abas.has(l.path));
}
