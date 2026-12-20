/*
 * Cálculo dos tons de uma área a partir de UMA cor escolhida pela pessoa.
 * Funções puras (sem Angular), testadas em paleta-area.spec.ts.
 */

export type AreaTema = 'negocios' | 'casa' | 'veiculos' | 'dieta' | 'jornada';

export const AREAS_TEMA: readonly AreaTema[] = ['negocios', 'casa', 'veiculos', 'dieta', 'jornada'];

/** A cor base padrão de cada área (igual a temas.css). */
export const COR_PADRAO: Readonly<Record<AreaTema, string>> = {
  negocios: '#4f46e5',
  casa: '#db2777',
  veiculos: '#0284c7',
  dieta: '#059669',
  jornada: '#ea580c',
};

/** Cores sugeridas na tela (todas já com bom contraste para texto branco). */
export const PALETA_SUGERIDA: readonly { cor: string; nome: string }[] = [
  { cor: '#4f46e5', nome: 'Anil' },
  { cor: '#2563eb', nome: 'Azul' },
  { cor: '#0284c7', nome: 'Celeste' },
  { cor: '#0891b2', nome: 'Ciano' },
  { cor: '#0d9488', nome: 'Verde-água' },
  { cor: '#059669', nome: 'Verde' },
  { cor: '#b45309', nome: 'Caramelo' },
  { cor: '#ea580c', nome: 'Laranja' },
  { cor: '#e11d48', nome: 'Framboesa' },
  { cor: '#db2777', nome: 'Rosa' },
  { cor: '#9333ea', nome: 'Roxo' },
  { cor: '#475569', nome: 'Grafite' },
];

/** Os tons que cada área usa (mesmos sufixos de --tema-<area>-*). */
export interface TonsArea {
  fundo: string;
  suave: string;
  borda: string;
  claro: string;
  segunda: string;
  base: string;
  forte: string;
  escuro: string;
  rgb: string;
}

/** Contraste mínimo do botão (texto branco em negrito sobre a cor base). */
export const CONTRASTE_BOTAO = 3;
/** Contraste mínimo de texto escrito na cor "forte" sobre fundo claro. */
export const CONTRASTE_TEXTO = 4.5;

type Rgb = [number, number, number];

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** "#ABC", "abc123"… → "#aabbcc" (minúsculo). Inválido → null. */
export function normalizarHex(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const m = HEX.exec(valor.trim());
  if (!m) return null;
  let h = m[1].toLowerCase();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return `#${h}`;
}

function paraRgb(hex: string): Rgb {
  const h = normalizarHex(hex) ?? '#000000';
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

function paraHex([r, g, b]: Rgb): string {
  return '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
}

/** Mistura a cor com outra (peso = quanto da OUTRA cor entra, 0 a 1). */
function misturar(hex: string, outra: Rgb, peso: number): string {
  const c = paraRgb(hex);
  return paraHex(c.map((v, i) => v + (outra[i] - v) * peso) as Rgb);
}

const BRANCO: Rgb = [255, 255, 255];
const PRETO: Rgb = [0, 0, 0];

function luminancia(hex: string): number {
  const [r, g, b] = paraRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste (WCAG) entre a cor e o branco: de 1 a 21. */
export function contrasteComBranco(hex: string): number {
  return 1.05 / (luminancia(hex) + 0.05);
}

/** Escurece aos poucos até o texto branco ter o contraste mínimo. */
export function garantirContraste(hex: string, minimo: number): string {
  let cor = normalizarHex(hex) ?? '#000000';
  for (let i = 0; i < 40 && contrasteComBranco(cor) < minimo; i++) {
    cor = misturar(cor, PRETO, 0.06);
  }
  return cor;
}

function paraHsl([r, g, b]: Rgb): [number, number, number] {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === rr ? (gg - bb) / d + (gg < bb ? 6 : 0) : max === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4;
  h *= 60;
  return [h, s, l];
}

function deHsl(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/** Segunda cor do degradê: a mesma cor, girada um pouco no círculo das cores. */
function segundaCor(base: string): string {
  const [h, s, l] = paraHsl(paraRgb(base));
  return garantirContraste(paraHex(deHsl((h + 22) % 360, s, l)), CONTRASTE_BOTAO);
}

/**
 * Todos os tons de uma área a partir de uma cor.
 * A cor base é escurecida se o texto branco ficaria difícil de ler.
 */
export function gerarTons(corEscolhida: string): TonsArea {
  const base = garantirContraste(corEscolhida, CONTRASTE_BOTAO);
  const forte = garantirContraste(misturar(base, PRETO, 0.16), CONTRASTE_TEXTO);
  const escuro = garantirContraste(misturar(base, PRETO, 0.38), 7);
  return {
    fundo: misturar(base, BRANCO, 0.93),
    suave: misturar(base, BRANCO, 0.86),
    borda: misturar(base, BRANCO, 0.74),
    claro: misturar(base, BRANCO, 0.52),
    segunda: segundaCor(base),
    base,
    forte,
    escuro,
    rgb: paraRgb(base).join(', '),
  };
}

/** Nome da variável CSS de cada tom (ex.: --tema-casa-forte). */
export function variaveisDaArea(area: AreaTema, tons: TonsArea): [string, string][] {
  const p = `--tema-${area}`;
  return [
    [`${p}-fundo`, tons.fundo],
    [`${p}-suave`, tons.suave],
    [`${p}-borda`, tons.borda],
    [`${p}-claro`, tons.claro],
    [`${p}-2`, tons.segunda],
    [p, tons.base],
    [`${p}-forte`, tons.forte],
    [`${p}-escuro`, tons.escuro],
    [`${p}-rgb`, tons.rgb],
  ];
}

/** Lê o que veio do armazenamento, aceitando só áreas e cores válidas. */
export function lerEscolhas(bruto: unknown): Partial<Record<AreaTema, string>> {
  const saida: Partial<Record<AreaTema, string>> = {};
  if (!bruto || typeof bruto !== 'object') return saida;
  for (const area of AREAS_TEMA) {
    const cor = normalizarHex((bruto as Record<string, unknown>)[area]);
    if (cor && cor !== COR_PADRAO[area]) saida[area] = cor;
  }
  return saida;
}
