import {
  MedidaRegistro,
  errosDosValores,
  hojeIso,
  lerMedida,
  normalizarMedida,
  pontosDaMedida,
  resumirMedidas,
  textoDiferenca,
  ultimosValores,
  validarMedidaEntrada,
} from './dieta-medidas';

const reg = (id: string, data: string, v: Partial<MedidaRegistro>): MedidaRegistro => ({
  id,
  data_medicao: data,
  observacao: null,
  created_at: `${data}T10:00:00Z`,
  ...v,
});

describe('Dieta — medidas corporais', () => {
  const agora = new Date(2026, 11, 15, 22, 30); // 15/12/2026 22h30 (local)

  it('lê números com vírgula ou ponto e até 1 casa', () => {
    expect(lerMedida('82,5')).toBe(82.5);
    expect(lerMedida(' 90 ')).toBe(90);
    expect(lerMedida('')).toBeNull();
    expect(lerMedida('82,55')).toBeNaN();
    expect(lerMedida('abc')).toBeNaN();
  });

  it('hoje usa o dia local (22h30 ainda é dia 15)', () => {
    expect(hojeIso(agora)).toBe('2026-12-15');
  });

  it('valida faixa de cada medida', () => {
    expect(errosDosValores({ cintura_cm: 30 }).cintura_cm).toContain('Entre 40 e 200');
    expect(errosDosValores({ gordura_pct: 80 }).gordura_pct).toContain('%');
    expect(errosDosValores({ braco_cm: NaN }).braco_cm).toContain('1 casa');
    expect(errosDosValores({ cintura_cm: 85, quadril_cm: null })).toEqual({});
  });

  it('exige data válida, não futura, e pelo menos uma medida', () => {
    const ok = { dataMedicao: '2026-12-15', valores: { cintura_cm: 85 }, observacao: '' };
    expect(validarMedidaEntrada(ok, agora)).toBeNull();
    expect(validarMedidaEntrada({ ...ok, dataMedicao: '2026-12-16' }, agora)).toContain('futuro');
    expect(validarMedidaEntrada({ ...ok, dataMedicao: '1999-12-31' }, agora)).toContain('2000');
    expect(validarMedidaEntrada({ ...ok, dataMedicao: '' }, agora)).toContain('data');
    expect(validarMedidaEntrada({ ...ok, valores: {} }, agora)).toContain('pelo menos uma');
    expect(validarMedidaEntrada({ ...ok, valores: { cintura_cm: 10 } }, agora)).toContain('Confira');
    expect(validarMedidaEntrada({ ...ok, observacao: 'x'.repeat(201) }, agora)).toContain('200');
  });

  it('converte numeric do banco (texto) em número', () => {
    const r = normalizarMedida({ id: 'a', data_medicao: '2026-12-01', cintura_cm: '85.5', quadril_cm: null, created_at: 'x' });
    expect(r.cintura_cm).toBe(85.5);
    expect(r.quadril_cm).toBeNull();
    expect(r.gordura_pct).toBeNull();
  });

  it('resume cada medida pela primeira e pela última vez em que foi medida', () => {
    const registros = [
      reg('1', '2026-10-01', { cintura_cm: 90, quadril_cm: 104 }),
      reg('3', '2026-12-01', { cintura_cm: 86.5 }),
      reg('2', '2026-11-01', { cintura_cm: 88, gordura_pct: 28 }),
    ];
    const r = resumirMedidas(registros);
    expect(r.map((x) => x.def.chave)).toEqual(['cintura_cm', 'quadril_cm', 'gordura_pct']); // ordem fixa
    const cintura = r[0]!;
    expect(cintura.atual).toBe(86.5);
    expect(cintura.diferenca).toBe(-3.5);
    expect(cintura.desde).toBe('2026-10-01');
    expect(cintura.medicoes).toBe(3);
    // Quadril só foi medido uma vez: sem variação
    expect(r[1]!.atual).toBe(104);
    expect(r[1]!.diferenca).toBeNull();
    expect(ultimosValores(registros)).toEqual({ cintura_cm: 86.5, quadril_cm: 104, gordura_pct: 28 });
  });

  it('pontos do gráfico ficam em ordem cronológica e pulam dias sem a medida', () => {
    const registros = [
      reg('2', '2026-11-01', { quadril_cm: 103 }),
      reg('1', '2026-10-01', { cintura_cm: 90 }),
      reg('3', '2026-12-01', { cintura_cm: 87 }),
    ];
    const pts = pontosDaMedida(registros, 'cintura_cm');
    expect(pts.map((p) => p.y)).toEqual([90, 87]);
    expect(pts[0]!.x).toBeLessThan(pts[1]!.x);
  });

  it('texto da variação', () => {
    expect(textoDiferenca(-2.5, 'cm')).toBe('−2,5 cm');
    expect(textoDiferenca(1, '%')).toBe('+1 p.p.');
    expect(textoDiferenca(0, 'cm')).toBe('sem mudança');
  });
});
