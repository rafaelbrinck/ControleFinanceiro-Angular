/**
 * Utilitários de data/duração do módulo Dieta.
 * Todas as funções de "dia" usam o fuso horário local do dispositivo.
 * Semana: segunda-feira 00:00 até domingo 23:59 (horário local).
 */

/** Chave do dia local no formato yyyy-MM-dd. */
export function chaveDiaLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Início da semana (segunda-feira 00:00, horário local) que contém `ref`. */
export function inicioSemanaLocal(ref: Date = new Date()): Date {
  const offset = (ref.getDay() + 6) % 7; // segunda = 0
  return new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - offset);
}

/** Data efetiva de um registro: data_registro, com fallback para created_at. */
export function dataEfetiva(r: { data_registro: string | null; created_at: string }): Date {
  return new Date(r.data_registro ?? r.created_at);
}

function diaAnterior(chave: string): string {
  const [y, m, d] = chave.split('-').map(Number);
  return chaveDiaLocal(new Date(y!, m! - 1, d! - 1));
}

/**
 * Sequências de dias ativos.
 * - atual: dias consecutivos terminando hoje; se hoje ainda não tem atividade,
 *   a sequência de ontem continua valendo até o fim do dia.
 * - melhor: maior sequência de dias consecutivos no histórico.
 */
export function calcularSequencias(
  diasAtivos: ReadonlySet<string>,
  hoje: Date = new Date(),
): { atual: number; melhor: number } {
  if (diasAtivos.size === 0) return { atual: 0, melhor: 0 };

  const chaveHoje = chaveDiaLocal(hoje);
  let cursor = diasAtivos.has(chaveHoje) ? chaveHoje : diaAnterior(chaveHoje);
  let atual = 0;
  while (diasAtivos.has(cursor)) {
    atual++;
    cursor = diaAnterior(cursor);
  }

  let melhor = 0;
  for (const dia of diasAtivos) {
    if (diasAtivos.has(diaAnterior(dia))) continue; // não é início de sequência
    let tamanho = 0;
    let c = dia;
    while (diasAtivos.has(c)) {
      tamanho++;
      const [y, m, d] = c.split('-').map(Number);
      c = chaveDiaLocal(new Date(y!, m! - 1, d! + 1));
    }
    melhor = Math.max(melhor, tamanho);
  }

  return { atual, melhor: Math.max(melhor, atual) };
}

/** 1800 → "30 min", 3600 → "1h", 5400 → "1h 30min", 0 → "0 min". */
export function formatarDuracao(segundos: number): string {
  const totalMin = Math.round(Math.max(0, segundos) / 60);
  const h = Math.floor(totalMin / 60);
  const min = totalMin % 60;
  if (h === 0) return `${min} min`;
  if (min === 0) return `${h}h`;
  return `${h}h ${min}min`;
}

const fmtDiaMes = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });
const fmtDiaMesAno = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

/** "Hoje", "Ontem", "12 de dez." ou "12 de dez. de 2025". */
export function formatarDataRelativa(d: Date, hoje: Date = new Date()): string {
  const chave = chaveDiaLocal(d);
  const chaveHoje = chaveDiaLocal(hoje);
  if (chave === chaveHoje) return 'Hoje';
  if (chave === diaAnterior(chaveHoje)) return 'Ontem';
  return d.getFullYear() === hoje.getFullYear() ? fmtDiaMes.format(d) : fmtDiaMesAno.format(d);
}

const fmtPeso = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
});

/** 82.4 → "82,4" */
export function formatarPeso(kg: number): string {
  return fmtPeso.format(kg);
}

const fmtInteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/** 1250 → "1.250" */
export function formatarInteiro(n: number): string {
  return fmtInteiro.format(n);
}
