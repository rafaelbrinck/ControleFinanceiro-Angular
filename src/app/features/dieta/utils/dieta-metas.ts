import { PESO_MAX, PESO_MIN } from './dieta-validacoes';

/**
 * Tipos de meta semanal que o app sabe medir a partir dos registros reais.
 * O código é gravado em `dieta_metas.tipo`; a semana é sempre segunda a domingo
 * (horário local), a mesma regra do dashboard.
 */
export const TIPOS_META_SEMANAL = {
  minutos_semana: {
    rotulo: 'Minutos de exercício',
    icone: 'bi-stopwatch',
    unidade: 'min',
    fonte: 'exercicio',
    min: 10,
    max: 2000,
    padrao: 150,
    passo: 10,
    titulo: (v: number) => `Treinar ${v} minutos por semana`,
  },
  sessoes_semana: {
    rotulo: 'Sessões de treino',
    icone: 'bi-lightning-charge',
    unidade: 'sessões',
    fonte: 'exercicio',
    min: 1,
    max: 21,
    padrao: 4,
    passo: 1,
    titulo: (v: number) => `Fazer ${v} ${v === 1 ? 'treino' : 'treinos'} por semana`,
  },
  dias_ativos_semana: {
    rotulo: 'Dias ativos',
    icone: 'bi-calendar-check',
    unidade: 'dias',
    fonte: 'exercicio',
    min: 1,
    max: 7,
    padrao: 4,
    passo: 1,
    titulo: (v: number) => `Me exercitar em ${v} ${v === 1 ? 'dia' : 'dias'} da semana`,
  },
  pesagens_semana: {
    rotulo: 'Pesagens',
    icone: 'bi-speedometer',
    unidade: 'pesagens',
    fonte: 'peso',
    min: 1,
    max: 14,
    padrao: 2,
    passo: 1,
    titulo: (v: number) => `Me pesar ${v} ${v === 1 ? 'vez' : 'vezes'} por semana`,
  },
} as const;

export type TipoMetaSemanal = keyof typeof TIPOS_META_SEMANAL;

export const CODIGOS_META_SEMANAL = Object.keys(TIPOS_META_SEMANAL) as TipoMetaSemanal[];

export function ehTipoMetaSemanal(tipo: string | null | undefined): tipo is TipoMetaSemanal {
  return !!tipo && Object.prototype.hasOwnProperty.call(TIPOS_META_SEMANAL, tipo);
}

/** Retorna a mensagem de erro (pt-BR) ou null se o valor da meta semanal for válido. */
export function validarMetaSemanal(tipo: string, valor: number): string | null {
  if (!ehTipoMetaSemanal(tipo)) return 'Escolha o tipo de meta.';
  const def = TIPOS_META_SEMANAL[tipo];
  if (!Number.isInteger(valor)) return 'Informe um número inteiro.';
  if (valor < def.min || valor > def.max) {
    return `Informe um valor entre ${def.min} e ${def.max} ${def.unidade}.`;
  }
  return null;
}

/** Retorna a mensagem de erro (pt-BR) ou null se a meta de peso for válida. */
export function validarPesoMeta(valor: number): string | null {
  if (!Number.isFinite(valor)) return 'Informe um peso válido.';
  if (valor < PESO_MIN || valor > PESO_MAX) {
    return `Informe um peso entre ${PESO_MIN} e ${PESO_MAX} kg.`;
  }
  if (Math.abs(valor * 100 - Math.round(valor * 100)) > 1e-6) {
    return 'Use no máximo duas casas decimais.';
  }
  return null;
}

export interface ProgressoPesoMeta {
  meta: number;
  atual: number | null;
  /** Quanto falta (positivo = perder, negativo = ganhar); nulo sem pesagem. */
  restante: number | null;
  atingida: boolean;
}

/** Tolerância para considerar a meta de peso atingida (kg). */
export const TOLERANCIA_PESO_META = 0.1;

/** Distância até a meta de peso a partir da pesagem mais recente. */
export function calcularProgressoPesoMeta(meta: number, atual: number | null): ProgressoPesoMeta {
  if (atual === null) return { meta, atual, restante: null, atingida: false };
  const restante = Math.round((atual - meta) * 100) / 100;
  return { meta, atual, restante, atingida: Math.abs(restante) <= TOLERANCIA_PESO_META };
}
