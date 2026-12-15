import { ExercicioEntrada, PesoEntrada } from '@app/shared/models/dieta';
import { TIPO_MAX } from './dieta-tipos-exercicio';

/** Limites aceitos para uma pesagem (kg). */
export const PESO_MIN = 20;
export const PESO_MAX = 400;
/** Tolerância para diferença de relógio entre aparelho e servidor. */
const TOLERANCIA_FUTURO_MS = 5 * 60 * 1000;

/**
 * Converte o texto digitado em número. Aceita vírgula ou ponto como decimal
 * ("82,4", "82.4"). Retorna null se não for um número válido.
 */
export function lerNumeroDecimal(texto: string | null | undefined): number | null {
  const limpo = (texto ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(limpo)) return null;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

/** Retorna a mensagem de erro (pt-BR) ou null se a pesagem for válida. */
export function validarPesoEntrada(e: PesoEntrada, agora: Date = new Date()): string | null {
  if (!Number.isFinite(e.peso)) return 'Informe um peso válido.';
  if (e.peso < PESO_MIN || e.peso > PESO_MAX) {
    return `O peso deve estar entre ${PESO_MIN} e ${PESO_MAX} kg.`;
  }
  const t = e.dataRegistro?.getTime();
  if (!Number.isFinite(t)) return 'Informe a data da pesagem.';
  if (t > agora.getTime() + TOLERANCIA_FUTURO_MS) return 'A data da pesagem não pode estar no futuro.';
  if (e.dataRegistro.getFullYear() < 2000) return 'Informe uma data a partir do ano 2000.';
  return null;
}

/** Date → valor de <input type="datetime-local"> (horário local, "yyyy-MM-ddTHH:mm"). */
export function paraDatetimeLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Valor de <input type="datetime-local"> → Date (interpretado no horário local). */
export function deDatetimeLocal(valor: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(valor ?? '');
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  const data = new Date(y, mo - 1, d, h, mi);
  return Number.isNaN(data.getTime()) ? null : data;
}

// ─── Exercícios ──────────────────────────────────────────────

/** Duração máxima de uma sessão (24 h), em segundos. */
export const DURACAO_MAX_SEGUNDOS = 24 * 60 * 60;

/**
 * Horas + minutos → segundos (inteiro). Só aceita inteiros não negativos
 * e minutos de 0 a 59; caso contrário retorna null. Sem ponto flutuante.
 */
export function horasMinutosParaSegundos(horas: number, minutos: number): number | null {
  if (!Number.isInteger(horas) || !Number.isInteger(minutos)) return null;
  if (horas < 0 || minutos < 0 || minutos > 59) return null;
  return horas * 3600 + minutos * 60;
}

/**
 * Segundos → horas + minutos, arredondando para o minuto mais próximo
 * (registros antigos podem ter segundos quebrados). Ex.: 5400 → 1h 30min.
 */
export function segundosParaHorasMinutos(segundos: number): { horas: number; minutos: number } {
  const totalMin = Math.round(Math.max(0, Math.trunc(Number(segundos) || 0)) / 60);
  return { horas: Math.floor(totalMin / 60), minutos: totalMin % 60 };
}

/** Lê um campo inteiro do formulário ("", "  2 " → 0 / 2). Retorna null se inválido. */
export function lerInteiro(valor: string | number | null | undefined): number | null {
  if (valor === null || valor === undefined) return 0;
  const texto = String(valor).trim();
  if (texto === '') return 0;
  if (!/^\d{1,3}$/.test(texto)) return null;
  return Number(texto);
}

/** Retorna a mensagem de erro (pt-BR) ou null se o exercício for válido. */
export function validarExercicioEntrada(
  e: ExercicioEntrada,
  agora: Date = new Date(),
): string | null {
  const tipo = (e.tipo ?? '').trim();
  if (!tipo) return 'Escolha o tipo de exercício.';
  if (tipo.length > TIPO_MAX) return `O tipo deve ter no máximo ${TIPO_MAX} caracteres.`;
  if (!Number.isInteger(e.segundos) || e.segundos <= 0) return 'Informe uma duração maior que zero.';
  if (e.segundos > DURACAO_MAX_SEGUNDOS) return 'A duração não pode passar de 24 horas.';
  const t = e.dataRegistro?.getTime();
  if (!Number.isFinite(t)) return 'Informe a data do exercício.';
  if (t > agora.getTime() + TOLERANCIA_FUTURO_MS) return 'A data do exercício não pode estar no futuro.';
  if (e.dataRegistro.getFullYear() < 2000) return 'Informe uma data a partir do ano 2000.';
  return null;
}
