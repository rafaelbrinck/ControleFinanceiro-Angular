// Regras puras da leitura de NFC-e do RS (sem rede, sem Deno): testáveis com
// `node --test supabase/functions/nfce-ler/nfce.test.ts`.
// Nada do consumidor (CPF, nome) é extraído: só mercado, totais e produtos.

export interface ItemNota {
  codigo: string | null;
  nome: string;
  quantidade: number;
  unidade: string | null;
  valorUnitario: number | null;
  valorTotal: number;
}

export interface NotaLida {
  chave: string;
  mercado: string;
  emitidaEm: string;
  total: number;
  desconto: number;
  valorPago: number | null;
  itens: ItemNota[];
}

export const HOST_RS = 'dfe-portal.svrs.rs.gov.br';
export const MAX_ITENS = 300;

export function chaveAcessoValida(chave: string): boolean {
  if (!/^\d{44}$/.test(chave)) return false;
  let soma = 0;
  for (let i = 42, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1) soma += Number(chave[i]) * peso;
  const resto = soma % 11;
  return (resto < 2 ? 0 : 11 - resto) === Number(chave[43]);
}

/**
 * Valida o parâmetro "p" do QR (chave|versão|ambiente|...|hash).
 * Só NFC-e (modelo 65) do RS (43). O endereço consultado é sempre montado
 * aqui, nunca vem do app: a função não serve para buscar outros sites.
 */
export function validarParametro(p: unknown): { ok: true; chave: string; url: string } | { ok: false; erro: string } {
  if (typeof p !== 'string' || p.length > 200) return { ok: false, erro: 'QR Code inválido.' };
  const m = /^(\d{44})(\|[0-9A-Za-z.]+){3,7}$/.exec(p.trim());
  if (!m || !chaveAcessoValida(m[1])) return { ok: false, erro: 'Esse QR Code não é de uma nota fiscal de compra (NFC-e).' };
  const chave = m[1];
  if (chave.slice(20, 22) !== '65') return { ok: false, erro: 'Esse QR Code não é de uma nota fiscal de consumidor (NFC-e).' };
  if (!chave.startsWith('43')) return { ok: false, erro: 'Por enquanto só dá para ler notas do Rio Grande do Sul.' };
  return { ok: true, chave, url: `https://${HOST_RS}/Dfe/QrCodeNFce?p=${encodeURIComponent(p.trim())}` };
}

/** A página às vezes vem em UTF-8, às vezes em Windows-1252. */
export function decodificar(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function entidades(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (todo, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : todo;
    }
    return ENTIDADES[e.toLowerCase()] ?? todo;
  });
}

/** HTML → texto limpo numa linha. */
export function texto(html: string): string {
  return entidades(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** "1.234,56" → 1234.56 ; "0,3" → 0.3 */
export function numeroBr(s: string | undefined | null): number | null {
  const m = /-?\d{1,3}(?:\.\d{3})*(?:,\d+)?|-?\d+(?:,\d+)?/.exec(s ?? '');
  if (!m) return null;
  const n = Number(m[0].replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function span(html: string, classe: string): string | null {
  const m = new RegExp(`<span[^>]*class="${classe}"[^>]*>([\\s\\S]*?)</span>`, 'i').exec(html);
  return m ? m[1] : null;
}

/** "UND9" → "UND"; "KG9" → "KG" (o número é código interno do mercado). */
function unidade(s: string): string | null {
  const u = s.replace(/^UN:\s*/i, '').trim().replace(/\d+$/, '').trim();
  return u ? u.slice(0, 10) : null;
}

function arred(n: number, casas = 2): number {
  const f = 10 ** casas;
  return Math.round(n * f) / f;
}

/** Lê os produtos e o resumo da página de consulta da NFC-e do RS. */
export function lerNota(html: string, chave: string): NotaLida {
  const itens: ItemNota[] = [];
  for (const m of html.matchAll(/<tr[^>]*id="Item \+ \d+"[^>]*>([\s\S]*?)<\/tr>/gi)) {
    if (itens.length >= MAX_ITENS) break;
    const tr = m[1];
    const nome = texto(span(tr, 'txtTit') ?? '').slice(0, 120);
    const quantidade = numeroBr(texto(span(tr, 'Rqtd') ?? '').replace(/^Qtde\.?:/i, ''));
    const valorTotal = numeroBr(texto(span(tr, 'valor') ?? ''));
    if (!nome || !quantidade || quantidade <= 0 || valorTotal === null || valorTotal < 0) continue;
    const cod = /:\s*([^)]+?)\s*\)/.exec(texto(span(tr, 'RCod') ?? ''));
    const vlUnit = texto(span(tr, 'RvlUnit') ?? '').match(/\d[\d.]*(?:,\d+)?/g);
    itens.push({
      codigo: cod ? cod[1].slice(0, 60) : null,
      nome,
      quantidade: arred(quantidade, 4),
      unidade: unidade(texto(span(tr, 'RUN') ?? '')),
      valorUnitario: vlUnit ? numeroBr(vlUnit[vlUnit.length - 1]) : null,
      valorTotal: arred(valorTotal),
    });
  }
  if (!itens.length) throw new Error('SEM_ITENS');

  const corrido = texto(html);
  const valorApos = (rotulo: RegExp): number | null => {
    const m = rotulo.exec(corrido);
    return m ? numeroBr(m[1]) : null;
  };
  const somaItens = arred(itens.reduce((s, i) => s + i.valorTotal, 0));
  const total = valorApos(/Valor total R\$:?\s*([\d.,]+)/i) ?? somaItens;
  const desconto = valorApos(/Descontos? R\$:?\s*([\d.,]+)/i) ?? 0;
  const valorPago = valorApos(/Valor a pagar R\$:?\s*([\d.,]+)/i);

  const topo = /<div[^>]*class="txtTopo"[^>]*>([\s\S]*?)<\/div>/i.exec(html);
  const mercado = (topo ? texto(topo[1]) : '').slice(0, 120) || `Mercado ${chave.slice(6, 20)}`;

  // Horário da emissão (Brasília). Sem ele, usa o mês que está na chave.
  const e = /Emiss\S{1,3}o:\s*(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?/i.exec(corrido);
  const emitidaEm = e
    ? `${e[3]}-${e[2]}-${e[1]}T${e[4]}:${e[5]}:${e[6] ?? '00'}-03:00`
    : `20${chave.slice(2, 4)}-${chave.slice(4, 6)}-01T12:00:00-03:00`;

  return { chave, mercado, emitidaEm, total, desconto, valorPago, itens };
}
