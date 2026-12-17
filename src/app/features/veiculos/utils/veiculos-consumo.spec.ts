import { AbastecimentoConsumo, calcularTrechosConsumo, montarRelatorioCombustivel } from './veiculos-consumo';

const ab = (
  data: string,
  odometro: number,
  litros: number,
  completou_tanque: boolean,
  valor_total = litros * 6,
  id?: number,
): AbastecimentoConsumo => ({ data, odometro, litros, completou_tanque, valor_total, id });

describe('veiculos-consumo · trechos (tanque cheio → tanque cheio)', () => {
  it('tanques cheios seguidos: km ÷ litros do segundo', () => {
    const t = calcularTrechosConsumo([ab('2026-12-01', 10000, 40, true), ab('2026-12-10', 10500, 40, true)]);
    expect(t.length).toBe(1);
    expect(t[0].km).toBe(500);
    expect(t[0].kmPorLitro).toBeCloseTo(12.5, 5);
  });

  it('soma os litros do abastecimento parcial no meio (exemplo da revisão)', () => {
    const t = calcularTrechosConsumo([
      ab('2026-12-01', 10000, 40, true),
      ab('2026-12-05', 10300, 20, false),
      ab('2026-12-10', 10600, 25, true),
    ]);
    expect(t.length).toBe(1);
    expect(t[0].de).toBe('2026-12-01');
    expect(t[0].ate).toBe('2026-12-10');
    expect(t[0].km).toBe(600);
    expect(t[0].litros).toBe(45);
    expect(t[0].kmPorLitro).toBeCloseTo(13.333, 2);
  });

  it('custo por km usa o valor de todos os abastecimentos do trecho', () => {
    const t = calcularTrechosConsumo([
      ab('2026-12-01', 10000, 40, true, 240),
      ab('2026-12-05', 10300, 20, false, 120),
      ab('2026-12-10', 10600, 25, true, 150),
    ]);
    expect(t[0].custoPorKm).toBeCloseTo(270 / 600, 5);
  });

  it('ignora o que vem antes do primeiro tanque cheio', () => {
    const t = calcularTrechosConsumo([
      ab('2026-11-20', 9800, 10, false),
      ab('2026-12-01', 10000, 40, true),
      ab('2026-12-10', 10400, 32, true),
    ]);
    expect(t.length).toBe(1);
    expect(t[0].litros).toBe(32);
  });

  it('parcial no fim (sem tanque cheio depois) não gera trecho', () => {
    const t = calcularTrechosConsumo([ab('2026-12-01', 10000, 40, true), ab('2026-12-05', 10300, 20, false)]);
    expect(t).toEqual([]);
  });

  it('ordena pelo km, mesmo lançado fora de ordem', () => {
    const t = calcularTrechosConsumo([
      ab('2026-12-10', 10600, 25, true),
      ab('2026-12-01', 10000, 40, true),
      ab('2026-12-05', 10300, 20, false),
    ]);
    expect(t[0].km).toBe(600);
    expect(t[0].litros).toBe(45);
  });

  it('km repetido não gera trecho com divisão por zero', () => {
    const t = calcularTrechosConsumo([
      ab('2026-12-01', 10000, 40, true, 240, 1),
      ab('2026-12-01', 10000, 5, true, 30, 2),
      ab('2026-12-10', 10400, 32, true, 192, 3),
    ]);
    expect(t.length).toBe(1);
    expect(t[0].km).toBe(400);
    expect(t[0].litros).toBe(32);
  });

  it('vários trechos seguidos', () => {
    const t = calcularTrechosConsumo([
      ab('2026-12-01', 10000, 40, true),
      ab('2026-12-08', 10480, 40, true),
      ab('2026-12-15', 10900, 30, true),
    ]);
    expect(t.map((x) => x.km)).toEqual([480, 420]);
    expect(t[1].kmPorLitro).toBeCloseTo(14, 5);
  });
});

describe('veiculos-consumo · relatório do período', () => {
  const historico = [
    ab('2026-11-25', 9600, 35, true, 210),
    ab('2026-12-01', 10000, 40, true, 240),
    ab('2026-12-05', 10300, 20, false, 120),
    ab('2026-12-10', 10600, 25, true, 150),
  ];
  const doMes = historico.filter((a) => a.data >= '2026-12-01');

  it('totais só com os abastecimentos do mês', () => {
    const r = montarRelatorioCombustivel(historico, doMes, '2026-12-01', '2026-12-31');
    expect(r.totalGasto).toBe(510);
    expect(r.totalLitros).toBe(85);
    expect(r.mediaPrecoLitro).toBeCloseTo(6, 5);
    expect(r.qtdAbastecimentos).toBe(3);
  });

  it('consumo médio ponderado dos trechos que terminam no mês', () => {
    const r = montarRelatorioCombustivel(historico, doMes, '2026-12-01', '2026-12-31');
    // Trechos: 25/11→01/12 (400 km, 40 L) e 01/12→10/12 (600 km, 45 L)
    expect(r.trechos.length).toBe(2);
    expect(r.kmPercorridosEstimados).toBe(1000);
    expect(r.consumoMedioKmL!).toBeCloseTo(1000 / 85, 5);
    expect(r.custoMedioPorKm!).toBeCloseTo((240 + 270) / 1000, 5);
    expect(r.melhorConsumo!.km).toBe(600);
    expect(r.piorConsumo!.km).toBe(400);
  });

  it('mês sem trecho completo: consumo nulo', () => {
    const r = montarRelatorioCombustivel([ab('2026-12-01', 10000, 40, true)], [], '2026-12-01', '2026-12-31');
    expect(r.consumoMedioKmL).toBeNull();
    expect(r.custoMedioPorKm).toBeNull();
    expect(r.mediaPrecoLitro).toBe(0);
  });
});
