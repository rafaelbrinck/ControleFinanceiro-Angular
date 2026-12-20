import { categoriaParecida, codigoParaSalvar, formatarLinha, lerBoleto, linhaDigitavel, modulo10, soDigitos, vencimentoDoFator } from './boleto';

// Boletos de teste gerados por uma implementação independente (Python) das regras FEBRABAN.
const BANC_BARRAS = '34198168700000123451091234567812345678901230';
const BANC_LINHA = '34191.09123 34567.812341 56789.012301 8 16870000012345';
const LUZ_BARRAS = '83610000001599000122027011512345678901234567';
const LUZ_LINHA = '83610000001-4 59900012202-9 70115123456-7 78901234567-2';
const AGUA_LINHA = '828900000008875000459995999999999997999999999997';
const SEM_VALOR = '00196167400000000000000002345678901234567817';
const HOJE = new Date(2026, 11, 20);

function lido(texto: string) {
  const r = lerBoleto(texto, HOJE);
  if (!r.ok) throw new Error(r.erro);
  return r.boleto;
}

describe('boleto', () => {
  it('módulo 10 e limpeza', () => {
    expect(modulo10('341910912')).toBe(3);
    expect(soDigitos(' 341.91-09 ')).toBe('3419109');
  });

  it('bancário: código de barras e linha digitável dão o mesmo resultado', () => {
    const a = lido(BANC_BARRAS);
    const b = lido(BANC_LINHA);
    expect(a.tipo).toBe('bancario');
    expect(a.valor).toBe(123.45);
    expect(a.vencimento).toBe('2027-01-10');
    expect(b).toEqual(a);
    expect(a.nomeSugerido).toBeNull();
  });

  it('bancário sem valor', () => {
    const b = lido(SEM_VALOR);
    expect(b.valor).toBeNull();
    expect(b.vencimento).toBe('2026-12-28');
  });

  it('fator de vencimento usa a base mais próxima de hoje', () => {
    expect(vencimentoDoFator(0, HOJE)).toBeNull();
    expect(vencimentoDoFator(9999, new Date(2025, 1, 20))).toBe('2025-02-21');
    expect(vencimentoDoFator(1000, new Date(2025, 1, 20))).toBe('2025-02-22');
    expect(vencimentoDoFator(1687, HOJE)).toBe('2027-01-10');
  });

  it('arrecadação: luz com valor, segmento e data no campo livre', () => {
    const a = lido(LUZ_BARRAS);
    expect(a.tipo).toBe('arrecadacao');
    expect(a.valor).toBe(159.9);
    expect(a.vencimento).toBe('2027-01-15');
    expect(a.nomeSugerido).toBe('Luz');
    expect(lido(LUZ_LINHA)).toEqual(a);
  });

  it('arrecadação: água no módulo 11, sem data', () => {
    const a = lido(AGUA_LINHA);
    expect(a.valor).toBe(87.5);
    expect(a.vencimento).toBeNull();
    expect(a.nomeSugerido).toBe('Água');
  });

  it('recusa tamanho errado e dígito trocado', () => {
    expect(lerBoleto('123', HOJE).ok).toBeFalse();
    expect(lerBoleto('', HOJE).ok).toBeFalse();
    const trocado = BANC_BARRAS.slice(0, 20) + (BANC_BARRAS[20] === '9' ? '0' : '9') + BANC_BARRAS.slice(21);
    const r = lerBoleto(trocado, HOJE);
    expect(r.ok).toBeFalse();
    if (!r.ok) expect(r.erro).toContain('não confere');
    const linhaTrocada = BANC_LINHA.replace('34191.09123', '34191.09124');
    expect(lerBoleto(linhaTrocada, HOJE).ok).toBeFalse();
  });

  it('acha categoria parecida ignorando acentos', () => {
    const cats = [
      { id: 1, nome: 'Mercado' },
      { id: 2, nome: 'Energia Elétrica' },
      { id: 3, nome: 'Água e Esgoto' },
    ];
    expect(categoriaParecida(cats, lido(LUZ_BARRAS).palavrasCategoria)?.id).toBe(2);
    expect(categoriaParecida(cats, lido(AGUA_LINHA).palavrasCategoria)?.id).toBe(3);
    expect(categoriaParecida(cats, [])).toBeNull();
    expect(categoriaParecida(cats, ['internet'])).toBeNull();
  });

  it('código de barras volta para a linha digitável impressa', () => {
    expect(formatarLinha(linhaDigitavel(BANC_BARRAS))).toBe(BANC_LINHA);
    expect(formatarLinha(linhaDigitavel(LUZ_BARRAS))).toBe(LUZ_LINHA);
    expect(linhaDigitavel(lido(AGUA_LINHA).codigoBarras)).toBe(AGUA_LINHA);
    expect(linhaDigitavel('123')).toBe('');
  });

  it('código para salvar: sempre a linha conferida, ou nada', () => {
    expect(codigoParaSalvar(BANC_BARRAS)).toBe(soDigitos(BANC_LINHA));
    expect(codigoParaSalvar(LUZ_LINHA)).toBe(soDigitos(LUZ_LINHA));
    expect(codigoParaSalvar(BANC_LINHA.replace('34191.09123', '34191.09124'))).toBeNull();
    expect(codigoParaSalvar('')).toBeNull();
    expect(formatarLinha('12ab3')).toBe('123');
  });
});
