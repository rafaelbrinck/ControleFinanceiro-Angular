/** Item de navegação do módulo Veículos. */
export interface VeiLink {
  label: string;
  /** Rótulo curto para a barra de abas do celular. */
  labelCurto: string;
  path: string;
  icon: string;
  /** Prefixos de URL que também acendem este item (ex.: endereços antigos). */
  ativoEm?: readonly string[];
}

export interface VeiGrupo {
  titulo: string | null;
  links: readonly VeiLink[];
}

const INICIO: VeiLink = { label: 'Início', labelCurto: 'Início', path: '/veiculos', icon: 'bi-speedometer2' };
const HISTORICO: VeiLink = {
  label: 'Histórico',
  labelCurto: 'Histórico',
  path: '/veiculos/historico',
  icon: 'bi-clock-history',
  ativoEm: ['/veiculos/abastecimentos', '/veiculos/manutencoes'],
};
const RELATORIOS: VeiLink = {
  label: 'Relatórios',
  labelCurto: 'Relatórios',
  path: '/veiculos/relatorios',
  icon: 'bi-bar-chart',
};
const MEUS: VeiLink = { label: 'Meus veículos', labelCurto: 'Veículos', path: '/veiculos/meus', icon: 'bi-car-front' };

/** Menu lateral (computador), agrupado por assunto. */
export const GRUPOS_VEICULOS: readonly VeiGrupo[] = [
  { titulo: null, links: [INICIO] },
  { titulo: 'Gastos', links: [HISTORICO, RELATORIOS] },
  { titulo: 'Cadastro', links: [MEUS] },
];

/** Abas do celular: as quatro cabem, sem "Mais". */
export const ABAS_VEICULOS: readonly VeiLink[] = [INICIO, HISTORICO, RELATORIOS, MEUS];

/** Remove query string, fragmento e barra final. */
export function caminhoDaUrl(url: string): string {
  return url.split(/[?#]/)[0]!.replace(/\/+$/, '') || '/';
}

/** O item está ativo na URL? Início só na raiz; os demais também em sub-rotas. */
export function linkAtivo(link: VeiLink, url: string): boolean {
  const caminho = caminhoDaUrl(url);
  const bate = (p: string) => caminho === p || caminho.startsWith(`${p}/`);
  if (link.path === INICIO.path) return caminho === INICIO.path;
  return bate(link.path) || (link.ativoEm ?? []).some(bate);
}
