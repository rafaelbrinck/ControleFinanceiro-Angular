import { CatalogoEntrada } from '@app/shared/models/dieta';

/** Código de barras: só dígitos, 8 a 14 (EAN-8, UPC-A, EAN-13, GTIN-14). */
export function normalizarCodigoBarras(texto: string | null | undefined): string {
  return (texto ?? '').replace(/\D/g, '');
}

/** Valida o dígito verificador GTIN (mesma regra para EAN-8/13, UPC-A e GTIN-14). */
export function codigoBarrasValido(texto: string | null | undefined): boolean {
  const c = normalizarCodigoBarras(texto);
  if (![8, 12, 13, 14].includes(c.length)) return false;
  const digitos = c.split('').map(Number);
  const verificador = digitos.pop()!;
  const soma = digitos
    .reverse()
    .reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === verificador;
}

/** Pré-preenchimento do cadastro no catálogo (campos que vieram da base externa). */
export interface PreenchimentoCatalogo {
  codigoBarras: string;
  nome: string;
  unidade: 'g' | 'ml';
  kcal100: number | null;
  proteinas100: number | null;
  carboidratos100: number | null;
  gorduras100: number | null;
  porcaoNome: string | null;
  porcaoQuantidade: number | null;
  /** Dados vieram do Open Food Facts (mostrar aviso para conferir com o rótulo). */
  externo: boolean;
}

const umaCasa = (n: number) => Math.round(n * 10) / 10;

function numero(v: unknown, max: number): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= max ? umaCasa(n) : null;
}

/**
 * Converte a resposta do Open Food Facts (API v2, campo `product`) para o
 * formato do catálogo (por 100 g/ml). Devolve null se não houver calorias.
 */
export function converterOpenFoodFacts(codigo: string, produto: unknown): PreenchimentoCatalogo | null {
  const p = (produto ?? {}) as Record<string, unknown>;
  const n = (p['nutriments'] ?? {}) as Record<string, unknown>;

  let kcal = numero(n['energy-kcal_100g'], 900);
  if (kcal === null) {
    const kj = numero(n['energy-kj_100g'] ?? n['energy_100g'], 3800);
    kcal = kj === null ? null : Math.round(kj / 4.184);
  }
  if (kcal === null) return null;

  const nomeBase = [p['product_name_pt'], p['product_name'], p['generic_name_pt'], p['generic_name']]
    .map((x) => (typeof x === 'string' ? x.trim() : ''))
    .find((x) => x.length >= 2) ?? '';
  const marca = typeof p['brands'] === 'string' ? (p['brands'] as string).split(',')[0]!.trim() : '';
  let nome = nomeBase || 'Produto';
  if (marca && !nome.toLowerCase().includes(marca.toLowerCase())) nome = `${nome} ${marca}`;
  nome = nome.replace(/\s+/g, ' ').slice(0, 80).trim();

  const quantidade = String(p['quantity'] ?? '').toLowerCase();
  const porcaoTexto = String(p['serving_size'] ?? '').toLowerCase();
  const ml = /\d\s*(ml|l)\b/.test(quantidade) || /\d\s*ml\b/.test(porcaoTexto);

  let proteinas = numero(n['proteins_100g'], 100);
  let carboidratos = numero(n['carbohydrates_100g'], 100);
  let gorduras = numero(n['fat_100g'], 100);
  // Dado inconsistente (soma > 100 g): descarta os macros e deixa para o usuário.
  if ((proteinas ?? 0) + (carboidratos ?? 0) + (gorduras ?? 0) > 100.5) {
    proteinas = carboidratos = gorduras = null;
  }

  const porcaoQtd = numero(p['serving_quantity'], 2000);
  const porcaoValida = porcaoQtd !== null && porcaoQtd >= 0.1;

  return {
    codigoBarras: codigo,
    nome,
    unidade: ml ? 'ml' : 'g',
    kcal100: Math.min(900, kcal),
    proteinas100: proteinas,
    carboidratos100: carboidratos,
    gorduras100: gorduras,
    porcaoNome: porcaoValida ? '1 porção' : null,
    porcaoQuantidade: porcaoValida ? porcaoQtd : null,
    externo: true,
  };
}

/** Pré-preenchimento vazio, quando o produto não está em nenhuma base. */
export function preenchimentoVazio(codigo: string): PreenchimentoCatalogo {
  return {
    codigoBarras: codigo,
    nome: '',
    unidade: 'g',
    kcal100: null,
    proteinas100: null,
    carboidratos100: null,
    gorduras100: null,
    porcaoNome: null,
    porcaoQuantidade: null,
    externo: false,
  };
}

/** Garante o tipo do campo para o insert (usado só quando há código). */
export type CatalogoEntradaComCodigo = CatalogoEntrada & { codigoBarras?: string | null };
