/**
 * Leitura de boletos (padrão FEBRABAN), sem internet: tudo sai dos números.
 *
 * - Bancário (cobrança): código de barras com 44 dígitos ou linha digitável com 47.
 *   Traz valor e vencimento (fator de vencimento).
 * - Arrecadação (água, luz, telefone, impostos): começa com 8, 44 ou 48 dígitos.
 *   Traz o valor e o segmento (que sugere o nome da conta); vencimento quase nunca.
 */

export type TipoBoleto = 'bancario' | 'arrecadacao';

export interface BoletoLido {
  tipo: TipoBoleto;
  /** Os 44 dígitos do código de barras. */
  codigoBarras: string;
  /** Valor em reais ou null quando o boleto não informa. */
  valor: number | null;
  /** Vencimento AAAA-MM-DD ou null quando o boleto não informa. */
  vencimento: string | null;
  /** Nome sugerido para a conta (só arrecadação). */
  nomeSugerido: string | null;
  /** Palavras para achar a categoria parecida (só arrecadação). */
  palavrasCategoria: readonly string[];
}

export type ResultadoBoleto = { ok: true; boleto: BoletoLido } | { ok: false; erro: string };

const ERRO_TAMANHO = 'Não parece um boleto. Confira se digitou todos os números (47 ou 48).';
const ERRO_DIGITO = 'Algum número não confere. Confira a digitação ou leia de novo.';

/** Base do fator de vencimento. O fator chegou a 9999 em 21/02/2025 e voltou para 1000 no dia seguinte. */
const BASE_FATOR_1 = Date.UTC(1997, 9, 7);
const BASE_FATOR_2 = Date.UTC(2022, 4, 29);
const DIA_MS = 86_400_000;

const SEGMENTOS: Record<string, { nome: string; palavras: string[] }> = {
  '1': { nome: 'IPTU / Prefeitura', palavras: ['iptu', 'prefeitura', 'imposto', 'taxa'] },
  '2': { nome: 'Água', palavras: ['agua', 'saneamento'] },
  '3': { nome: 'Luz', palavras: ['luz', 'energia', 'eletrica', 'gas'] },
  '4': { nome: 'Internet / Telefone', palavras: ['internet', 'telefone', 'celular', 'tv'] },
  '5': { nome: 'Taxa do governo', palavras: ['imposto', 'taxa', 'governo'] },
  '7': { nome: 'Multa de trânsito', palavras: ['multa', 'transito', 'carro', 'veiculo'] },
};

export function soDigitos(texto: string | null | undefined): string {
  return (texto ?? '').replace(/\D/g, '');
}

/** Módulo 10 (pesos 2,1 da direita para a esquerda). */
export function modulo10(numeros: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = numeros.length - 1; i >= 0; i--) {
    let p = Number(numeros[i]) * peso;
    if (p > 9) p = Math.floor(p / 10) + (p % 10);
    soma += p;
    peso = peso === 2 ? 1 : 2;
  }
  const resto = soma % 10;
  return resto === 0 ? 0 : 10 - resto;
}

/** Soma do módulo 11 com pesos 2..9 da direita para a esquerda. */
function somaModulo11(numeros: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = numeros.length - 1; i >= 0; i--) {
    soma += Number(numeros[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  return soma;
}

/** DV geral do boleto bancário: 0, 10 ou 11 viram 1. */
export function modulo11Bancario(numeros: string): number {
  const dv = 11 - (somaModulo11(numeros) % 11);
  return dv === 0 || dv === 10 || dv === 11 ? 1 : dv;
}

/** DV do boleto de arrecadação no módulo 11: 10 ou 11 viram 0. */
export function modulo11Arrecadacao(numeros: string): number {
  const dv = 11 - (somaModulo11(numeros) % 11);
  return dv >= 10 ? 0 : dv;
}

function dataIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Converte o fator (4 dígitos) na data mais próxima de hoje entre as duas bases. */
export function vencimentoDoFator(fator: number, hoje: Date): string | null {
  if (!fator) return null;
  const agora = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const candidatos = [BASE_FATOR_1 + fator * DIA_MS];
  if (fator >= 1000) candidatos.push(BASE_FATOR_2 + fator * DIA_MS);
  const melhor = candidatos.reduce((a, b) => (Math.abs(b - agora) < Math.abs(a - agora) ? b : a));
  return dataIso(melhor);
}

/** Linha digitável bancária (47) → código de barras (44), conferindo os 3 primeiros campos. */
function barrasDaLinhaBancaria(l: string): string | null {
  const campos: [string, string][] = [
    [l.slice(0, 9), l[9]!],
    [l.slice(10, 20), l[20]!],
    [l.slice(21, 31), l[31]!],
  ];
  if (campos.some(([c, dv]) => modulo10(c) !== Number(dv))) return null;
  return l.slice(0, 4) + l[32] + l.slice(33, 47) + l.slice(4, 9) + l.slice(10, 20) + l.slice(21, 31);
}

/** Linha de arrecadação (48) → código de barras (44), conferindo o DV de cada bloco. */
function barrasDaLinhaArrecadacao(l: string): string | null {
  const usaMod10 = l[2] === '6' || l[2] === '7';
  const calc = usaMod10 ? modulo10 : modulo11Arrecadacao;
  let barras = '';
  for (let i = 0; i < 4; i++) {
    const bloco = l.slice(i * 12, i * 12 + 11);
    if (calc(bloco) !== Number(l[i * 12 + 11])) return null;
    barras += bloco;
  }
  return barras;
}

function dvBancarioOk(b: string): boolean {
  return modulo11Bancario(b.slice(0, 4) + b.slice(5)) === Number(b[4]);
}

function dvArrecadacaoOk(b: string): boolean {
  const resto = b.slice(0, 3) + b.slice(4);
  const dv = Number(b[3]);
  if (b[2] === '6' || b[2] === '7') return modulo10(resto) === dv;
  return modulo11Arrecadacao(resto) === dv;
}

/** Data AAAAMMDD dentro do campo livre, só se for plausível (de 60 dias atrás a 1 ano à frente). */
function dataNoCampoLivre(b: string, hoje: Date): string | null {
  const t = b.slice(19, 27);
  const ano = Number(t.slice(0, 4));
  const mes = Number(t.slice(4, 6));
  const dia = Number(t.slice(6, 8));
  if (ano < 2000 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const ms = Date.UTC(ano, mes - 1, dia);
  if (new Date(ms).getUTCDate() !== dia) return null;
  const agora = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  if (ms < agora - 60 * DIA_MS || ms > agora + 366 * DIA_MS) return null;
  return dataIso(ms);
}

function lerBancario(b: string, hoje: Date): BoletoLido {
  const valor = Number(b.slice(9, 19)) / 100;
  return {
    tipo: 'bancario',
    codigoBarras: b,
    valor: valor > 0 ? valor : null,
    vencimento: vencimentoDoFator(Number(b.slice(5, 9)), hoje),
    nomeSugerido: null,
    palavrasCategoria: [],
  };
}

function lerArrecadacao(b: string, hoje: Date): BoletoLido {
  // 6 e 8 = valor em reais; 7 e 9 = valor de referência (não é dinheiro).
  const valorReal = b[2] === '6' || b[2] === '8';
  const valor = valorReal ? Number(b.slice(4, 15)) / 100 : 0;
  const segmento = SEGMENTOS[b[1]!];
  return {
    tipo: 'arrecadacao',
    codigoBarras: b,
    valor: valor > 0 ? valor : null,
    vencimento: dataNoCampoLivre(b, hoje),
    nomeSugerido: segmento?.nome ?? null,
    palavrasCategoria: segmento?.palavras ?? [],
  };
}

/** Aceita código de barras (44), linha digitável bancária (47) ou de arrecadação (48), com ou sem pontos. */
export function lerBoleto(texto: string | null | undefined, hoje = new Date()): ResultadoBoleto {
  const d = soDigitos(texto);
  let barras: string | null;

  if (d.length === 44) barras = d;
  else if (d.length === 47 && d[0] !== '8') barras = barrasDaLinhaBancaria(d);
  else if (d.length === 48 && d[0] === '8') barras = barrasDaLinhaArrecadacao(d);
  else return { ok: false, erro: ERRO_TAMANHO };

  if (!barras) return { ok: false, erro: ERRO_DIGITO };

  if (barras[0] === '8') {
    if (!'6789'.includes(barras[2]!) || !dvArrecadacaoOk(barras)) return { ok: false, erro: ERRO_DIGITO };
    return { ok: true, boleto: lerArrecadacao(barras, hoje) };
  }
  if (!dvBancarioOk(barras)) return { ok: false, erro: ERRO_DIGITO };
  return { ok: true, boleto: lerBancario(barras, hoje) };
}

function semAcento(t: string): string {
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Primeira categoria cujo nome contém alguma das palavras do boleto. */
export function categoriaParecida<T extends { id: number | string; nome: string }>(
  categorias: readonly T[],
  palavras: readonly string[],
): T | null {
  if (!palavras.length) return null;
  for (const p of palavras) {
    const achada = categorias.find((c) => semAcento(c.nome ?? '').includes(p));
    if (achada) return achada;
  }
  return null;
}

/**
 * Código de barras (44) → linha digitável (47 bancário, 48 arrecadação), só dígitos.
 * É o número que o app do banco aceita em "pagar boleto → digitar código".
 */
export function linhaDigitavel(barras: string): string {
  const b = soDigitos(barras);
  if (b.length !== 44) return '';
  if (b[0] === '8') {
    const calc = b[2] === '6' || b[2] === '7' ? modulo10 : modulo11Arrecadacao;
    let linha = '';
    for (let i = 0; i < 4; i++) {
      const bloco = b.slice(i * 11, i * 11 + 11);
      linha += bloco + calc(bloco);
    }
    return linha;
  }
  const c1 = b.slice(0, 4) + b.slice(19, 24);
  const c2 = b.slice(24, 34);
  const c3 = b.slice(34, 44);
  return c1 + modulo10(c1) + c2 + modulo10(c2) + c3 + modulo10(c3) + b[4] + b.slice(5, 19);
}

/** Código salvo na conta: só a linha digitável conferida (47 ou 48 dígitos), senão null. */
export function codigoParaSalvar(texto: string | null | undefined): string | null {
  const lido = lerBoleto(texto);
  return lido.ok ? linhaDigitavel(lido.boleto.codigoBarras) || null : null;
}

/** Linha digitável com pontos e espaços, como vem impressa no boleto. */
export function formatarLinha(texto: string | null | undefined): string {
  const l = soDigitos(texto);
  if (l.length === 47) {
    return `${l.slice(0, 5)}.${l.slice(5, 10)} ${l.slice(10, 15)}.${l.slice(15, 21)} ${l.slice(21, 26)}.${l.slice(26, 32)} ${l[32]} ${l.slice(32 + 1)}`;
  }
  if (l.length === 48) {
    return [0, 1, 2, 3].map((i) => `${l.slice(i * 12, i * 12 + 11)}-${l[i * 12 + 11]}`).join(' ');
  }
  return l;
}
