import { Jornada, TipoJornada } from '@app/shared/models/jornada';

/** Um trecho trabalhado: Entrada → Saída (saída null = ainda aberto). */
export interface Periodo {
  /** Dia da entrada (AAAA-MM-DD, horário local). O trecho conta para esse dia. */
  dia: string;
  entrada: Date;
  saida: Date | null;
  idEntrada?: string;
  idSaida?: string;
  minutos: number;
  /** Entrada de hoje ainda sem saída: conta até agora. */
  emAndamento: boolean;
  /** Entrada de outro dia sem saída: provável esquecimento, não conta. */
  semSaida: boolean;
}

/** "AAAA-MM-DD" no horário local. */
export function diaLocal(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${dia}`;
}

/** "AAAA-MM-DD" → Date à meia-noite local. */
export function dataDoDia(dia: string): Date {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(a, m - 1, d);
}

export function somarDias(dia: string, n: number): string {
  const d = dataDoDia(dia);
  d.setDate(d.getDate() + n);
  return diaLocal(d);
}

const minutosEntre = (a: Date, b: Date) => Math.max(0, Math.floor((b.getTime() - a.getTime()) / 60000));

/**
 * Junta os pontos em trechos Entrada → Saída, em ordem de horário.
 * - Duas entradas seguidas: vale a primeira (a segunda é toque repetido).
 * - Saída sem entrada antes: ignorada.
 * - Trecho que passa da meia-noite conta inteiro no dia da entrada.
 * - Entrada sem saída: se for de hoje, conta até agora; se for de outro dia,
 *   fica marcada como "sem saída" e não soma horas.
 */
export function montarPeriodos(registros: readonly Jornada[], agora = new Date()): Periodo[] {
  const ordenados = registros
    .filter((r) => r.created_at && r.tipo)
    .map((r) => ({ ...r, quando: new Date(r.created_at!) }))
    .filter((r) => !Number.isNaN(r.quando.getTime()))
    .sort((a, b) => a.quando.getTime() - b.quando.getTime());

  const hoje = diaLocal(agora);
  const periodos: Periodo[] = [];
  let aberta: { quando: Date; id?: string } | null = null;

  for (const r of ordenados) {
    if (r.tipo === 'Entrada') {
      if (!aberta) aberta = { quando: r.quando, id: r.id };
      continue;
    }
    if (!aberta) continue;
    periodos.push({
      dia: diaLocal(aberta.quando),
      entrada: aberta.quando,
      saida: r.quando,
      idEntrada: aberta.id,
      idSaida: r.id,
      minutos: minutosEntre(aberta.quando, r.quando),
      emAndamento: false,
      semSaida: false,
    });
    aberta = null;
  }

  if (aberta) {
    const dia = diaLocal(aberta.quando);
    const emAndamento = dia === hoje;
    periodos.push({
      dia,
      entrada: aberta.quando,
      saida: null,
      idEntrada: aberta.id,
      minutos: emAndamento ? minutosEntre(aberta.quando, agora) : 0,
      emAndamento,
      semSaida: !emAndamento,
    });
  }
  return periodos;
}

/** Próximo botão: Saída só se há uma entrada de hoje em aberto. */
export function proximoTipo(periodos: readonly Periodo[]): TipoJornada {
  return periodos.some((p) => p.emAndamento) ? 'Saida' : 'Entrada';
}

export function minutosDoDia(periodos: readonly Periodo[], dia: string): number {
  return periodos.filter((p) => p.dia === dia).reduce((s, p) => s + p.minutos, 0);
}

/** Segunda-feira da semana do dia. */
export function inicioDaSemana(dia: string): string {
  const dow = dataDoDia(dia).getDay(); // 0 = domingo
  return somarDias(dia, dow === 0 ? -6 : 1 - dow);
}

export interface DiaSemana {
  dia: string;
  letra: string;
  numero: number;
  minutos: number;
}

const LETRAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

/** Os 7 dias (segunda a domingo) da semana do dia escolhido. */
export function semanaDoDia(periodos: readonly Periodo[], dia: string): DiaSemana[] {
  const seg = inicioDaSemana(dia);
  return Array.from({ length: 7 }, (_, i) => {
    const d = somarDias(seg, i);
    const data = dataDoDia(d);
    return { dia: d, letra: LETRAS[data.getDay()], numero: data.getDate(), minutos: minutosDoDia(periodos, d) };
  });
}

export interface ResumoMes {
  minutos: number;
  diasTrabalhados: number;
  mediaPorDia: number;
  maiorDia: { dia: string; minutos: number } | null;
}

export function resumoDoMes(periodos: readonly Periodo[], dia: string): ResumoMes {
  const mes = dia.slice(0, 7);
  const porDia = new Map<string, number>();
  for (const p of periodos) {
    if (!p.dia.startsWith(mes) || p.minutos <= 0) continue;
    porDia.set(p.dia, (porDia.get(p.dia) ?? 0) + p.minutos);
  }
  let minutos = 0;
  let maiorDia: ResumoMes['maiorDia'] = null;
  for (const [d, m] of porDia) {
    minutos += m;
    if (!maiorDia || m > maiorDia.minutos) maiorDia = { dia: d, minutos: m };
  }
  const diasTrabalhados = porDia.size;
  return { minutos, diasTrabalhados, mediaPorDia: diasTrabalhados ? Math.round(minutos / diasTrabalhados) : 0, maiorDia };
}

/** Pausas entre trechos do mesmo dia (minutos entre uma saída e a entrada seguinte). */
export function pausasDoDia(periodos: readonly Periodo[], dia: string): number[] {
  const doDia = periodos.filter((p) => p.dia === dia);
  const pausas: number[] = [];
  for (let i = 1; i < doDia.length; i++) {
    const antes = doDia[i - 1].saida;
    if (antes) pausas.push(minutosEntre(antes, doDia[i].entrada));
  }
  return pausas;
}

/** 125 → "2h 05m"; 0 → "0h 00m". */
export function formatarDuracao(minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

/** "08:05". */
export function formatarHora(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** "Hoje", "Ontem" ou "terça, 15 dez". */
export function rotuloDia(dia: string, hoje: string): string {
  if (dia === hoje) return 'Hoje';
  if (dia === somarDias(hoje, -1)) return 'Ontem';
  const d = dataDoDia(dia);
  return `${DIAS_SEMANA[d.getDay()]}, ${d.getDate()} ${MESES[d.getMonth()]}`;
}

// ── Ponto esquecido (registrar com horário escolhido) ──────────

/** Até quantos dias para trás dá para lançar um ponto esquecido. */
export const DIAS_MAX_PONTO_MANUAL = 31;

/** "AAAA-MM-DD" + "HH:MM" → Date local. Null se inválido. */
export function montarDataHora(dia: string, hora: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}$/.test(hora)) return null;
  const [h, m] = hora.split(':').map(Number);
  if (h > 23 || m > 59) return null;
  const d = dataDoDia(dia);
  d.setHours(h, m, 0, 0);
  return diaLocal(d) === dia ? d : null;
}

/** Erro do ponto esquecido, ou null se pode salvar. */
export function validarPontoManual(dia: string, hora: string, registros: readonly Jornada[], agora = new Date()): string | null {
  const quando = montarDataHora(dia, hora);
  if (!quando) return 'Escolha o dia e a hora.';
  if (quando.getTime() > agora.getTime()) return 'O horário não pode ser no futuro.';
  if (dia < somarDias(diaLocal(agora), -DIAS_MAX_PONTO_MANUAL)) {
    return `Dá para lançar pontos de até ${DIAS_MAX_PONTO_MANUAL} dias atrás.`;
  }
  const mesmoMinuto = registros.some((r) => {
    if (!r.created_at) return false;
    const t = new Date(r.created_at);
    return diaLocal(t) === dia && formatarHora(t) === hora;
  });
  if (mesmoMinuto) return 'Já existe um ponto neste mesmo horário.';
  return null;
}

/** Tipo sugerido para um ponto esquecido no dia: Saída se o dia tem entrada aberta. */
export function tipoSugerido(periodos: readonly Periodo[], dia: string): TipoJornada {
  const doDia = periodos.filter((p) => p.dia === dia);
  const ultimo = doDia[doDia.length - 1];
  return ultimo && !ultimo.saida ? 'Saida' : 'Entrada';
}
