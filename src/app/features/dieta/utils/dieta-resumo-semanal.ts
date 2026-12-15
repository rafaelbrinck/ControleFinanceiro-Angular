import { AguaRegistro, AlimentoRegistro, ExercicioRegistro, PesoRegistro } from '@app/shared/models/dieta';
import { chaveDiaLocal, dataEfetiva } from './dieta-datas';

const SIGLAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
/** Mesma regra do bônus de XP: 3+ refeições e calorias a até 10% da meta. */
const TOLERANCIA_META = 0.1;
const REFEICOES_MIN_META = 3;

export interface DiaResumo {
  chave: string;
  sigla: string;
  kcal: number;
  proteinas: number;
  aguaMl: number;
  refeicoes: number;
  temRegistro: boolean;
  dentroMeta: boolean;
  futuro: boolean;
}

export interface ResumoSemanal {
  inicio: Date;
  dias: DiaResumo[];
  /** Média de kcal nos dias com registro (null se nenhum). */
  kcalMedia: number | null;
  proteinaMedia: number | null;
  diasComRegistro: number;
  diasDentroMeta: number;
  diasAguaMeta: number;
  treinos: { sessoes: number; segundos: number };
  peso: { media: number | null; mediaAnterior: number | null; variacao: number | null };
}

export interface EntradaResumoSemanal {
  alimentos: AlimentoRegistro[];
  agua: AguaRegistro[];
  exercicios: ExercicioRegistro[];
  pesos: PesoRegistro[];
  metaCalorias: number | null;
  metaAguaMl: number;
  /** Segunda-feira (00:00 local) da semana. */
  inicio: Date;
  agora?: Date;
}

const umaCasa = (n: number) => Math.round(n * 10) / 10;
const duas = (n: number) => Math.round(n * 100) / 100;

function mediaPeso(pesos: PesoRegistro[], de: number, ate: number): number | null {
  const v = pesos
    .filter((p) => {
      const t = dataEfetiva(p).getTime();
      return t >= de && t < ate && Number.isFinite(Number(p.peso));
    })
    .map((p) => Number(p.peso));
  return v.length ? duas(v.reduce((s, x) => s + x, 0) / v.length) : null;
}

/** Números da semana (segunda a domingo, horário local). Exportado para testes. */
export function calcularResumoSemanal(e: EntradaResumoSemanal): ResumoSemanal {
  const agora = e.agora ?? new Date();
  const hoje = chaveDiaLocal(agora);
  const ini = new Date(e.inicio.getFullYear(), e.inicio.getMonth(), e.inicio.getDate());
  const fim = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + 7);
  const limite = Math.min(fim.getTime(), agora.getTime() + 5 * 60 * 1000);

  const dias: DiaResumo[] = SIGLAS.map((sigla, i) => {
    const d = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + i);
    const chave = chaveDiaLocal(d);
    return { chave, sigla, kcal: 0, proteinas: 0, aguaMl: 0, refeicoes: 0, temRegistro: false, dentroMeta: false, futuro: chave > hoje };
  });
  const porChave = new Map(dias.map((d) => [d.chave, d]));
  const tiposPorDia = new Map<string, Set<string>>();
  const naSemana = (d: Date) => d.getTime() >= ini.getTime() && d.getTime() < limite;

  for (const a of e.alimentos) {
    const d = new Date(a.data_registro);
    if (!naSemana(d)) continue;
    const dia = porChave.get(chaveDiaLocal(d));
    if (!dia) continue;
    dia.kcal += Math.max(0, Math.trunc(Number(a.calorias) || 0));
    dia.proteinas += Number(a.proteinas) || 0;
    dia.temRegistro = true;
    const set = tiposPorDia.get(dia.chave) ?? new Set<string>();
    set.add(a.tipo_refeicao);
    tiposPorDia.set(dia.chave, set);
  }
  for (const w of e.agua) {
    const d = new Date(w.data_registro);
    if (!naSemana(d)) continue;
    const dia = porChave.get(chaveDiaLocal(d));
    if (dia) dia.aguaMl += Math.max(0, Math.trunc(Number(w.ml) || 0));
  }

  for (const dia of dias) {
    dia.proteinas = umaCasa(dia.proteinas);
    dia.refeicoes = tiposPorDia.get(dia.chave)?.size ?? 0;
    const m = e.metaCalorias;
    dia.dentroMeta =
      !!m && dia.refeicoes >= REFEICOES_MIN_META && Math.abs(dia.kcal - m) <= m * TOLERANCIA_META;
  }

  const comRegistro = dias.filter((d) => d.temRegistro);
  const treinos = { sessoes: 0, segundos: 0 };
  for (const x of e.exercicios) {
    if (!naSemana(dataEfetiva(x))) continue;
    treinos.sessoes++;
    treinos.segundos += Math.max(0, Math.trunc(Number(x.tempo) || 0));
  }

  const media = mediaPeso(e.pesos, ini.getTime(), limite);
  const anterior = mediaPeso(e.pesos, ini.getTime() - 7 * 86400000, ini.getTime());

  return {
    inicio: ini,
    dias,
    kcalMedia: comRegistro.length ? Math.round(comRegistro.reduce((s, d) => s + d.kcal, 0) / comRegistro.length) : null,
    proteinaMedia: comRegistro.length ? umaCasa(comRegistro.reduce((s, d) => s + d.proteinas, 0) / comRegistro.length) : null,
    diasComRegistro: comRegistro.length,
    diasDentroMeta: dias.filter((d) => d.dentroMeta).length,
    diasAguaMeta: dias.filter((d) => d.aguaMl >= e.metaAguaMl).length,
    treinos,
    peso: { media, mediaAnterior: anterior, variacao: media !== null && anterior !== null ? duas(media - anterior) : null },
  };
}
