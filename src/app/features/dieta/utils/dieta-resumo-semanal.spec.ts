import { AlimentoRegistro } from '@app/shared/models/dieta';
import { calcularResumoSemanal } from './dieta-resumo-semanal';

const local = (d: number, h = 12) => new Date(2026, 11, d, h);
const al = (d: number, tipo: string, kcal: number, prot: number | null = null, h = 12): AlimentoRegistro => ({
  id: `${d}-${tipo}-${h}`, data_registro: local(d, h).toISOString(), tipo_refeicao: tipo, nome: 'x', quantidade: null,
  calorias: kcal, proteinas: prot, carboidratos: null, gorduras: null, id_catalogo: null, gramas: null,
});

describe('Dieta — resumo semanal', () => {
  // Semana de segunda 14/12/2026 a domingo 20/12; "agora" = quarta 16/12 às 20h.
  const base = {
    agua: [
      { id: 'a1', data_registro: local(14, 9).toISOString(), ml: 2000 },
      { id: 'a2', data_registro: local(15, 9).toISOString(), ml: 500 },
    ],
    exercicios: [
      { id: 1, created_at: local(15).toISOString(), data_registro: local(15).toISOString(), tempo: 1800, tipo_exercicio: 'Corrida' },
      { id: 2, created_at: local(10).toISOString(), data_registro: local(10).toISOString(), tempo: 3600, tipo_exercicio: 'Corrida' },
    ],
    pesos: [
      { id: 1, created_at: local(8).toISOString(), data_registro: local(8).toISOString(), peso: 81 },
      { id: 2, created_at: local(14).toISOString(), data_registro: local(14).toISOString(), peso: 80.4 },
      { id: 3, created_at: local(16).toISOString(), data_registro: local(16).toISOString(), peso: 80 },
    ],
    metaCalorias: 2000,
    metaAguaMl: 2000,
    inicio: new Date(2026, 11, 14),
    agora: local(16, 20),
  };

  it('soma por dia e conta dias dentro da meta (3+ refeições, ±10%)', () => {
    const alimentos = [
      al(14, 'cafe_manha', 500, 20, 8), al(14, 'almoco', 900, 40), al(14, 'jantar', 600, 30, 19), // 2000, 3 refeições ✓
      al(15, 'almoco', 1900, 50), // perto da meta, mas só 1 refeição ✗
      al(16, 'cafe_manha', 300, null, 8),
    ];
    const r = calcularResumoSemanal({ ...base, alimentos });
    expect(r.dias.map((d) => d.kcal)).toEqual([2000, 1900, 300, 0, 0, 0, 0]);
    expect(r.dias[0]!.dentroMeta).toBeTrue();
    expect(r.dias[1]!.dentroMeta).toBeFalse();
    expect(r.diasDentroMeta).toBe(1);
    expect(r.diasComRegistro).toBe(3);
    expect(r.kcalMedia).toBe(1400);
    expect(r.proteinaMedia).toBe(46.7); // (90 + 50 + 0) / 3
    expect(r.dias[3]!.futuro).toBeTrue();
  });

  it('água, treinos e peso médio vs. semana anterior', () => {
    const r = calcularResumoSemanal({ ...base, alimentos: [] });
    expect(r.diasAguaMeta).toBe(1);
    expect(r.treinos).toEqual({ sessoes: 1, segundos: 1800 });
    expect(r.peso.media).toBe(80.2);
    expect(r.peso.mediaAnterior).toBe(81);
    expect(r.peso.variacao).toBe(-0.8);
    expect(r.kcalMedia).toBeNull();
  });
});
