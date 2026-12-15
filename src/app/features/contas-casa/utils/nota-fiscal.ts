import { ItemLista } from './lista-compras';

/** Produto como veio da nota (devolvido pela função nfce-ler). */
export interface ItemNota {
  codigo: string | null;
  nome: string;
  quantidade: number;
  unidade: string | null;
  valorUnitario: number | null;
  valorTotal: number;
}

/** Nota lida (sem nenhum dado do consumidor). */
export interface NotaLida {
  chave: string;
  mercado: string;
  emitidaEm: string;
  total: number;
  desconto: number;
  valorPago: number | null;
  itens: ItemNota[];
}

export type ParametroQr = { ok: true; p: string; chave: string } | { ok: false; erro: string };

/** Dígito verificador da chave de acesso (módulo 11, pesos 2..9). */
export function chaveAcessoValida(chave: string): boolean {
  if (!/^\d{44}$/.test(chave)) return false;
  let soma = 0;
  for (let i = 42, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1) soma += Number(chave[i]) * peso;
  const resto = soma % 11;
  return (resto < 2 ? 0 : 11 - resto) === Number(chave[43]);
}

/**
 * Aceita o texto do QR (link completo) ou só o parâmetro "p" e devolve o
 * parâmetro validado. Por enquanto só NFC-e (modelo 65) do RS (código 43).
 */
export function parametroDoQr(texto: string): ParametroQr {
  const bruto = (texto ?? '').trim();
  if (!bruto) return { ok: false, erro: 'Leia o QR Code ou cole o link da nota.' };

  let p = bruto;
  if (/^https?:\/\//i.test(bruto)) {
    let url: URL;
    try {
      url = new URL(bruto);
    } catch {
      return { ok: false, erro: 'Esse link não parece ser de uma nota fiscal.' };
    }
    p = url.searchParams.get('p') ?? '';
    if (!p) return { ok: false, erro: 'Esse link não parece ser de uma nota fiscal.' };
  } else {
    try {
      p = decodeURIComponent(bruto);
    } catch {
      // mantém como veio
    }
  }

  const m = /^(\d{44})(\|[0-9A-Za-z.]+){3,7}$/.exec(p);
  if (!m || !chaveAcessoValida(m[1])) return { ok: false, erro: 'Esse QR Code não é de uma nota fiscal de compra (NFC-e).' };
  const chave = m[1];
  if (chave.slice(20, 22) !== '65') return { ok: false, erro: 'Esse QR Code não é de uma nota fiscal de consumidor (NFC-e).' };
  if (!chave.startsWith('43')) return { ok: false, erro: 'Por enquanto só dá para ler notas do Rio Grande do Sul.' };
  return { ok: true, p, chave };
}

// ─── Sugestões: quais itens da lista vieram na nota ─────────────────────────

const IGNORAR = new Set([
  'de', 'do', 'da', 'dos', 'das', 'e', 'com', 'sem', 'em', 'tipo', 'cozido', 'cozida', 'cru', 'crua',
  'grelhado', 'grelhada', 'assado', 'assada', 'frito', 'frita', 'refogado', 'refogada', 'natura', 'pele',
]);

/** Palavras que contam: minúsculas, sem acento, sem números e sem palavras de preparo. */
export function palavras(texto: string): string[] {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length >= 2 && !/^\d+[a-z]*$/.test(p) && !IGNORAR.has(p));
}

/** "det" (nota abreviada) casa com "detergente"; "leite" casa com "leite". */
function casa(daLista: string, daNota: string): boolean {
  if (daLista === daNota) return true;
  if (daNota.length >= 3 && daLista.startsWith(daNota)) return true;
  return daLista.length >= 3 && daNota.startsWith(daLista);
}

/**
 * Para cada item da lista ainda não comprado, procura o produto da nota mais
 * parecido. A primeira palavra do item precisa aparecer na nota; vence quem
 * casa mais palavras. Cada produto da nota é usado no máximo uma vez.
 * Devolve id do item da lista → índice do produto na nota.
 */
export function sugerirMarcacoes(lista: ItemLista[], nota: ItemNota[]): Map<string, number> {
  const palavrasNota = nota.map((n) => palavras(n.nome));
  const candidatos: { id: string; indice: number; pontos: number }[] = [];
  for (const item of lista) {
    if (item.comprado) continue;
    const doItem = palavras(item.nome);
    if (!doItem.length) continue;
    palavrasNota.forEach((pn, indice) => {
      if (!pn.some((p) => casa(doItem[0], p))) return;
      const pontos = doItem.filter((w) => pn.some((p) => casa(w, p))).length / doItem.length;
      candidatos.push({ id: item.id, indice, pontos });
    });
  }
  candidatos.sort((a, b) => b.pontos - a.pontos);
  const usados = new Set<number>();
  const resultado = new Map<string, number>();
  for (const c of candidatos) {
    if (resultado.has(c.id) || usados.has(c.indice)) continue;
    resultado.set(c.id, c.indice);
    usados.add(c.indice);
  }
  return resultado;
}

/** "1,5" para pesados; "3" para unidades. */
export function descreverQuantidadeNota(i: { quantidade: number; unidade: string | null }): string {
  const q = Number.isInteger(i.quantidade) ? String(i.quantidade) : i.quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  return i.unidade ? `${q} ${i.unidade.toLowerCase()}` : q;
}

export function formatarReais(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
