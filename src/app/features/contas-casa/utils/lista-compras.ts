/** Lista de compras da família: regras puras. */

export interface ItemLista {
  id: string;
  id_familia: number;
  nome: string;
  quantidade: string | null;
  origem: 'avulso' | 'cardapio';
  semana: string | null;
  comprado: boolean;
  comprado_por: string | null;
  comprado_em: string | null;
  criado_por: string;
  created_at: string;
}

export const NOME_ITEM_MAX = 80;
export const QTD_ITEM_MAX = 40;

const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Mensagem (pt-BR) ou null. */
export function validarItem(nome: string, quantidade: string): string | null {
  const n = nome.trim();
  if (!n) return 'Escreva o que precisa comprar.';
  if (n.length > NOME_ITEM_MAX) return `Use até ${NOME_ITEM_MAX} caracteres.`;
  if (quantidade.trim().length > QTD_ITEM_MAX) return `Quantidade: até ${QTD_ITEM_MAX} caracteres.`;
  return null;
}

/**
 * "2 leite" / "leite 2" / "500g café" → nome + quantidade.
 * Atalho para digitar rápido no mercado; sem número, tudo vira nome.
 */
export function interpretarDigitado(texto: string): { nome: string; quantidade: string } {
  const t = texto.trim().replace(/\s+/g, ' ');
  const qtd = String.raw`(\d+(?:[.,]\d+)?\s?(?:kg|g|l|ml|un|und|cx|pct|dz)?)`;
  const inicio = new RegExp(`^${qtd}\\s+(.+)$`, 'i').exec(t);
  if (inicio && /\D/.test(inicio[2]!)) return { nome: inicio[2]!.replace(/^d[eo]s?\s+/i, ''), quantidade: inicio[1]! };
  const fim = new RegExp(`^(.+?)\\s+${qtd}$`, 'i').exec(t);
  if (fim && /\D/.test(fim[1]!)) return { nome: fim[1]!, quantidade: fim[2]! };
  return { nome: t, quantidade: '' };
}

/** Faltam (mais antigos primeiro, como foram lembrados) e comprados (mais recentes primeiro). */
export function separarLista(itens: ItemLista[]): { faltam: ItemLista[]; comprados: ItemLista[] } {
  const faltam = itens.filter((i) => !i.comprado).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const comprados = itens
    .filter((i) => i.comprado)
    .sort((a, b) => (b.comprado_em ?? '').localeCompare(a.comprado_em ?? ''));
  return { faltam, comprados };
}

/** Já existe um item igual ainda por comprar? (evita "leite" duas vezes) */
export function itemRepetido(itens: ItemLista[], nome: string): ItemLista | null {
  const n = normalizar(nome);
  return itens.find((i) => !i.comprado && normalizar(i.nome) === n) ?? null;
}

/** Filtra pelo texto digitado (sem acento, sem maiúscula). */
export function filtrarLista(itens: ItemLista[], termo: string): ItemLista[] {
  const t = normalizar(termo);
  return t ? itens.filter((i) => normalizar(i.nome).includes(t)) : itens;
}
