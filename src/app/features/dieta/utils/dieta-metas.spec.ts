import { DietaMeta, ResumoExercicios, ResumoPeso } from '@app/shared/models/dieta';
import { calcularProgressoMetas } from '../services/dieta-metas.service';
import {
  CODIGOS_META_SEMANAL,
  TIPOS_META_SEMANAL,
  calcularProgressoPesoMeta,
  ehTipoMetaSemanal,
  validarMetaSemanal,
  validarPesoMeta,
} from './dieta-metas';

function meta(tipo: string, valor: number): DietaMeta {
  return { id: tipo, tipo, titulo: tipo, descricao: null, valor_alvo: valor, unidade: null, ativa: true, data_inicio: null, data_fim: null };
}

describe('Dieta — validação de metas', () => {
  it('aceita valores dentro dos limites de cada tipo', () => {
    for (const c of CODIGOS_META_SEMANAL) {
      const d = TIPOS_META_SEMANAL[c];
      expect(validarMetaSemanal(c, d.min)).toBeNull();
      expect(validarMetaSemanal(c, d.max)).toBeNull();
      expect(validarMetaSemanal(c, d.padrao)).toBeNull();
      expect(validarMetaSemanal(c, d.min - 1)).not.toBeNull();
      expect(validarMetaSemanal(c, d.max + 1)).not.toBeNull();
    }
  });

  it('recusa tipo desconhecido e valor fracionário', () => {
    expect(validarMetaSemanal('calorias_dia', 10)).toContain('tipo');
    expect(validarMetaSemanal('sessoes_semana', 2.5)).toContain('inteiro');
    expect(validarMetaSemanal('dias_ativos_semana', 8)).toContain('entre 1 e 7');
    expect(ehTipoMetaSemanal('toString')).toBeFalse();
  });

  it('gera títulos em pt-BR com singular e plural', () => {
    expect(TIPOS_META_SEMANAL.sessoes_semana.titulo(1)).toBe('Fazer 1 treino por semana');
    expect(TIPOS_META_SEMANAL.minutos_semana.titulo(150)).toBe('Treinar 150 minutos por semana');
    expect(TIPOS_META_SEMANAL.pesagens_semana.titulo(2)).toBe('Me pesar 2 vezes por semana');
  });

  it('valida a meta de peso', () => {
    expect(validarPesoMeta(72.5)).toBeNull();
    expect(validarPesoMeta(72.35)).toBeNull();
    expect(validarPesoMeta(19.9)).toContain('entre');
    expect(validarPesoMeta(401)).toContain('entre');
    expect(validarPesoMeta(72.345)).toContain('duas casas');
    expect(validarPesoMeta(NaN)).not.toBeNull();
  });
});

describe('Dieta — progresso das metas', () => {
  it('distância até a meta de peso (perder, ganhar, atingida, sem pesagem)', () => {
    expect(calcularProgressoPesoMeta(75, 78.2)).toEqual({ meta: 75, atual: 78.2, restante: 3.2, atingida: false });
    expect(calcularProgressoPesoMeta(75, 73).restante).toBe(-2);
    expect(calcularProgressoPesoMeta(75, 75.1).atingida).toBeTrue();
    expect(calcularProgressoPesoMeta(75, null)).toEqual({ meta: 75, atual: null, restante: null, atingida: false });
  });

  it('metas semanais usam os resumos reais e não viram zero sem dados', () => {
    const ex = { segundosSemana: 5400, sessoesSemana: 3, diasAtivosSemana: ['a', 'b'] } as unknown as ResumoExercicios;
    const peso = { pesagensSemana: 1 } as unknown as ResumoPeso;
    const metas = [meta('minutos_semana', 150), meta('sessoes_semana', 3), meta('dias_ativos_semana', 4), meta('pesagens_semana', 2)];

    const [min, ses, dias, pes] = calcularProgressoMetas(metas, ex, peso);
    expect(min!.atual).toBe(90);
    expect(min!.percentual).toBe(60);
    expect(ses!.concluida).toBeTrue();
    expect(dias!.atual).toBe(2);
    expect(pes!.percentual).toBe(50);

    const semDados = calcularProgressoMetas(metas, null, null);
    expect(semDados.every((p) => p.atual === null && !p.concluida)).toBeTrue();
  });
});
