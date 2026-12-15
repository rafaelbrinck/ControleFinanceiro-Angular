import { META_CALORIAS_MAX, META_CALORIAS_MIN } from './dieta-alimentacao';

/**
 * Estimativa de gasto calórico e metas (fórmula de Mifflin-St Jeor).
 * É uma ESTIMATIVA de referência; não substitui orientação de nutricionista.
 */

export type SexoBiologico = 'M' | 'F';
export type NivelAtividade = 'sedentario' | 'leve' | 'moderado' | 'alto' | 'muito_alto';
export type ObjetivoMeta = 'perder' | 'manter' | 'ganhar';

export const NIVEIS_ATIVIDADE: readonly { codigo: NivelAtividade; rotulo: string; descricao: string; fator: number }[] = [
  { codigo: 'sedentario', rotulo: 'Sedentário', descricao: 'Pouco ou nenhum exercício', fator: 1.2 },
  { codigo: 'leve', rotulo: 'Leve', descricao: 'Exercício 1 a 3 vezes por semana', fator: 1.375 },
  { codigo: 'moderado', rotulo: 'Moderado', descricao: 'Exercício 3 a 5 vezes por semana', fator: 1.55 },
  { codigo: 'alto', rotulo: 'Alto', descricao: 'Exercício 6 a 7 vezes por semana', fator: 1.725 },
  { codigo: 'muito_alto', rotulo: 'Muito alto', descricao: 'Treino pesado diário ou trabalho físico', fator: 1.9 },
];

export const OBJETIVOS: readonly { codigo: ObjetivoMeta; rotulo: string; descricao: string; icone: string }[] = [
  { codigo: 'perder', rotulo: 'Perder peso', descricao: 'Cerca de 20% abaixo do gasto', icone: 'bi-arrow-down-circle' },
  { codigo: 'manter', rotulo: 'Manter', descricao: 'Igual ao gasto estimado', icone: 'bi-dash-circle' },
  { codigo: 'ganhar', rotulo: 'Ganhar massa', descricao: 'Cerca de 10% acima do gasto', icone: 'bi-arrow-up-circle' },
];

/** Proteína por kg de peso corporal, conforme o objetivo. */
const PROTEINA_G_KG: Record<ObjetivoMeta, number> = { perder: 1.6, manter: 1.2, ganhar: 1.8 };
/** Piso de calorias ao perder peso (nunca abaixo do metabolismo basal). */
const MINIMO_PERDER: Record<SexoBiologico, number> = { F: 1200, M: 1500 };

export const PROTEINA_META_MIN = 30;
export const PROTEINA_META_MAX = 300;

export interface DadosCalculo {
  sexo: SexoBiologico;
  idade: number;
  alturaCm: number;
  pesoKg: number;
  nivel: NivelAtividade;
  objetivo: ObjetivoMeta;
}

export interface ResultadoCalculo {
  /** Metabolismo basal (kcal/dia). */
  basal: number;
  /** Gasto diário estimado com a atividade (kcal/dia). */
  gasto: number;
  metaCalorias: number;
  metaProteinas: number;
  /** A meta de perda foi elevada pelo piso de segurança. */
  limitadaPeloPiso: boolean;
}

/** Idade completa em anos a partir de yyyy-MM-dd. Null se a data for inválida. */
export function calcularIdade(nascimento: string | null | undefined, hoje: Date = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(nascimento ?? '');
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let idade = hoje.getFullYear() - y;
  if (hoje.getMonth() + 1 < mo || (hoje.getMonth() + 1 === mo && hoje.getDate() < d)) idade--;
  return Number.isFinite(idade) ? idade : null;
}

export function validarDadosCalculo(d: Partial<DadosCalculo>): string | null {
  if (d.sexo !== 'M' && d.sexo !== 'F') return 'Escolha o sexo biológico (a fórmula usa essa informação).';
  if (d.idade === undefined || !Number.isFinite(d.idade) || d.idade < 14 || d.idade > 100) {
    return 'Informe uma data de nascimento válida (de 14 a 100 anos).';
  }
  if (!d.alturaCm || !Number.isFinite(d.alturaCm) || d.alturaCm < 120 || d.alturaCm > 230) {
    return 'Informe a altura em centímetros (de 120 a 230).';
  }
  if (!d.pesoKg || !Number.isFinite(d.pesoKg) || d.pesoKg < 30 || d.pesoKg > 300) {
    return 'Informe o peso atual (de 30 a 300 kg).';
  }
  if (!NIVEIS_ATIVIDADE.some((n) => n.codigo === d.nivel)) return 'Escolha o nível de atividade.';
  if (!OBJETIVOS.some((o) => o.codigo === d.objetivo)) return 'Escolha o objetivo.';
  return null;
}

const arredondar = (n: number, passo: number) => Math.round(n / passo) * passo;
const limitar = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function calcularMeta(d: DadosCalculo): ResultadoCalculo {
  const basal = 10 * d.pesoKg + 6.25 * d.alturaCm - 5 * d.idade + (d.sexo === 'M' ? 5 : -161);
  const fator = NIVEIS_ATIVIDADE.find((n) => n.codigo === d.nivel)?.fator ?? 1.2;
  const gasto = basal * fator;

  let alvo = gasto;
  let limitadaPeloPiso = false;
  if (d.objetivo === 'perder') {
    const piso = Math.min(gasto, Math.max(basal, MINIMO_PERDER[d.sexo]));
    alvo = gasto * 0.8;
    if (alvo < piso) {
      alvo = piso;
      limitadaPeloPiso = true;
    }
  } else if (d.objetivo === 'ganhar') {
    alvo = gasto * 1.1;
  }

  return {
    basal: Math.round(basal),
    gasto: Math.round(gasto),
    metaCalorias: limitar(arredondar(alvo, 50), META_CALORIAS_MIN, META_CALORIAS_MAX),
    metaProteinas: limitar(arredondar(d.pesoKg * PROTEINA_G_KG[d.objetivo], 5), PROTEINA_META_MIN, PROTEINA_META_MAX),
    limitadaPeloPiso,
  };
}
