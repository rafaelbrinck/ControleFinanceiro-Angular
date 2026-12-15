import {
  deDatetimeLocal,
  lerNumeroDecimal,
  paraDatetimeLocal,
  validarPesoEntrada,
} from './dieta-validacoes';

describe('Dieta — validações de peso', () => {
  it('lê decimais com vírgula ou ponto', () => {
    expect(lerNumeroDecimal('82,4')).toBe(82.4);
    expect(lerNumeroDecimal('82.45')).toBe(82.45);
    expect(lerNumeroDecimal(' 100 ')).toBe(100);
  });

  it('recusa formatos inválidos', () => {
    expect(lerNumeroDecimal('')).toBeNull();
    expect(lerNumeroDecimal('82,456')).toBeNull();
    expect(lerNumeroDecimal('abc')).toBeNull();
    expect(lerNumeroDecimal('-80')).toBeNull();
    expect(lerNumeroDecimal('1.000,5')).toBeNull();
  });

  it('valida faixa de peso e data', () => {
    const agora = new Date(2026, 11, 14, 12, 0);
    const ontem = new Date(2026, 11, 13, 8, 0);
    expect(validarPesoEntrada({ peso: 80, dataRegistro: ontem }, agora)).toBeNull();
    expect(validarPesoEntrada({ peso: 19.9, dataRegistro: ontem }, agora)).toContain('entre');
    expect(validarPesoEntrada({ peso: 401, dataRegistro: ontem }, agora)).toContain('entre');
    expect(validarPesoEntrada({ peso: 80, dataRegistro: new Date(2026, 11, 15) }, agora)).toContain('futuro');
    expect(validarPesoEntrada({ peso: 80, dataRegistro: new Date('x') }, agora)).toContain('data');
  });

  it('converte datetime-local no horário local (ida e volta)', () => {
    const d = new Date(2026, 0, 5, 7, 9);
    const texto = paraDatetimeLocal(d);
    expect(texto).toBe('2026-01-05T07:09');
    expect(deDatetimeLocal(texto)?.getTime()).toBe(d.getTime());
    expect(deDatetimeLocal('')).toBeNull();
  });
});
