import { calcularIdade, calcularMeta, validarDadosCalculo } from './dieta-calculo';

describe('Dieta — calculadora de meta', () => {
  it('calcula a idade completa', () => {
    expect(calcularIdade('1990-12-16', new Date(2026, 11, 15))).toBe(35);
    expect(calcularIdade('1990-12-15', new Date(2026, 11, 15))).toBe(36);
    expect(calcularIdade('', new Date())).toBeNull();
  });

  it('Mifflin-St Jeor: homem 30 anos, 180 cm, 80 kg, moderado, manter', () => {
    // basal = 800 + 1125 - 150 + 5 = 1780; gasto = 1780 * 1.55 = 2759
    const r = calcularMeta({ sexo: 'M', idade: 30, alturaCm: 180, pesoKg: 80, nivel: 'moderado', objetivo: 'manter' });
    expect(r.basal).toBe(1780);
    expect(r.gasto).toBe(2759);
    expect(r.metaCalorias).toBe(2750);
    expect(r.metaProteinas).toBe(95); // 80 * 1.2 = 96 → 95
  });

  it('perder: 20% abaixo do gasto, com piso de segurança', () => {
    const r = calcularMeta({ sexo: 'M', idade: 30, alturaCm: 180, pesoKg: 80, nivel: 'moderado', objetivo: 'perder' });
    expect(r.metaCalorias).toBe(2200); // 2759 * 0.8 = 2207 → 2200
    expect(r.metaProteinas).toBe(130); // 80 * 1.6 = 128 → 130
    expect(r.limitadaPeloPiso).toBeFalse();

    // Idoso sedentário: 20% abaixo do gasto ficaria abaixo do piso → usa o piso
    const h = calcularMeta({ sexo: 'M', idade: 70, alturaCm: 160, pesoKg: 55, nivel: 'sedentario', objetivo: 'perder' });
    // basal = 550 + 1000 - 350 + 5 = 1205; gasto = 1446; piso = min(1446, max(1205, 1500)) = 1446
    expect(h.limitadaPeloPiso).toBeTrue();
    expect(h.metaCalorias).toBe(1450);

    // Gasto abaixo de 1.200: a meta nunca passa do próprio gasto (não "manda comer mais" para perder)
    const p = calcularMeta({ sexo: 'F', idade: 60, alturaCm: 150, pesoKg: 50, nivel: 'sedentario', objetivo: 'perder' });
    expect(p.limitadaPeloPiso).toBeTrue();
    expect(p.metaCalorias).toBe(1150); // gasto 1.172 arredondado
  });

  it('ganhar: 10% acima do gasto', () => {
    const r = calcularMeta({ sexo: 'F', idade: 28, alturaCm: 165, pesoKg: 60, nivel: 'leve', objetivo: 'ganhar' });
    // basal = 600 + 1031.25 - 140 - 161 = 1330.25; gasto = 1829.1; +10% = 2012 → 2000
    expect(r.metaCalorias).toBe(2000);
    expect(r.metaProteinas).toBe(110); // 60 * 1.8 = 108 → 110
  });

  it('valida os dados', () => {
    const ok = { sexo: 'M' as const, idade: 30, alturaCm: 180, pesoKg: 80, nivel: 'leve' as const, objetivo: 'manter' as const };
    expect(validarDadosCalculo(ok)).toBeNull();
    expect(validarDadosCalculo({ ...ok, sexo: undefined })).toContain('sexo');
    expect(validarDadosCalculo({ ...ok, idade: 10 })).toContain('nascimento');
    expect(validarDadosCalculo({ ...ok, alturaCm: 90 })).toContain('altura');
    expect(validarDadosCalculo({ ...ok, pesoKg: 20 })).toContain('peso');
  });
});
