import { codigoBarrasValido, converterOpenFoodFacts, normalizarCodigoBarras, preenchimentoVazio } from './dieta-codigo-barras';

describe('Dieta — código de barras', () => {
  it('valida o dígito verificador (EAN-13, EAN-8, UPC-A)', () => {
    expect(codigoBarrasValido('4006381333931')).toBeTrue();
    expect(codigoBarrasValido('4006381333932')).toBeFalse();
    expect(codigoBarrasValido('96385074')).toBeTrue();
    expect(codigoBarrasValido('036000291452')).toBeTrue();
    expect(codigoBarrasValido('123')).toBeFalse();
    expect(normalizarCodigoBarras(' 4006381-333931 ')).toBe('4006381333931');
  });

  it('converte o produto do Open Food Facts para 100 g', () => {
    const p = converterOpenFoodFacts('4006381333931', {
      product_name_pt: 'Biscoito integral',
      brands: 'Marca X, Grupo Y',
      quantity: '200 g',
      serving_size: '30 g',
      serving_quantity: 30,
      nutriments: { 'energy-kcal_100g': 452.4, proteins_100g: 8.04, carbohydrates_100g: 65.33, fat_100g: 17 },
    });
    expect(p).toEqual({
      codigoBarras: '4006381333931',
      nome: 'Biscoito integral Marca X',
      unidade: 'g',
      kcal100: 452.4,
      proteinas100: 8,
      carboidratos100: 65.3,
      gorduras100: 17,
      porcaoNome: '1 porção',
      porcaoQuantidade: 30,
      externo: true,
    });
  });

  it('usa kJ quando falta kcal, detecta ml e descarta macros inconsistentes', () => {
    const p = converterOpenFoodFacts('96385074', {
      product_name: 'Suco de uva',
      quantity: '1 L',
      nutriments: { 'energy-kj_100g': 276, proteins_100g: 60, carbohydrates_100g: 60 },
    })!;
    expect(p.kcal100).toBe(66);
    expect(p.unidade).toBe('ml');
    expect(p.proteinas100).toBeNull();
    expect(p.carboidratos100).toBeNull();
    expect(p.porcaoNome).toBeNull();
  });

  it('sem calorias não pré-preenche', () => {
    expect(converterOpenFoodFacts('96385074', { product_name: 'X', nutriments: {} })).toBeNull();
    expect(preenchimentoVazio('96385074').externo).toBeFalse();
  });
});
