import {
  Abastecimento,
  EventoTimeline,
  ManutencaoDetalhada,
  RelatorioVeiculo,
  ResumoGastosMes,
  TrechoConsumo,
} from '@app/shared/models/veiculo';
import { MesRef } from './vei-mes';

/** Quanto do gasto do mês foi combustível e quanto foi manutenção (em %). */
export function fatiasGasto(r: Pick<ResumoGastosMes, 'abastecimentos' | 'manutencoes'>): {
  combustivel: number;
  manutencao: number;
} {
  const total = (r.abastecimentos || 0) + (r.manutencoes || 0);
  if (total <= 0) return { combustivel: 0, manutencao: 0 };
  const combustivel = Math.round((r.abastecimentos / total) * 100);
  return { combustivel, manutencao: 100 - combustivel };
}

/** "Hoje", "Ontem" ou "dd/mm". */
export function rotuloDia(data: string, hoje: string): string {
  const v = String(data || '').slice(0, 10);
  if (v === hoje) return 'Hoje';
  const [a, m, d] = hoje.split('-').map(Number);
  const ontem = new Date(a, m - 1, d - 1);
  const ontemISO = `${ontem.getFullYear()}-${String(ontem.getMonth() + 1).padStart(2, '0')}-${String(ontem.getDate()).padStart(2, '0')}`;
  if (v === ontemISO) return 'Ontem';
  return v.length === 10 ? `${v.slice(8, 10)}/${v.slice(5, 7)}` : data;
}

/** "27,3 km/L" (ou null sem dado). */
export function formatarKmL(valor: number | null | undefined): string | null {
  if (valor == null || !Number.isFinite(valor) || valor <= 0) return null;
  return `${valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km/L`;
}

export function formatarReais(valor: number | null | undefined): string {
  return (Number(valor) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Trecho de consumo que terminou por último (ou null). */
export function ultimoTrecho(rel: RelatorioVeiculo | null): TrechoConsumo | null {
  const trechos = rel?.combustivel.trechos ?? [];
  let ultimo: TrechoConsumo | null = null;
  for (const t of trechos) if (!ultimo || t.ate >= ultimo.ate) ultimo = t;
  return ultimo;
}

/** Texto curto para o cartão de consumo quando ainda não dá para calcular. */
export const SEM_CONSUMO = 'precisa de 2 tanques cheios';

/** O serviço de Veículos usa mês de 1 a 12. */
export function mesDoServico(ref: MesRef): { mes: number; ano: number } {
  return { mes: ref.mes + 1, ano: ref.ano };
}

/** Segunda linha de um lançamento na lista: "Hoje · 34.438 km · 9,5 L". */
export function linhaLancamento(e: EventoTimeline, hoje: string): string {
  const partes = [rotuloDia(e.data, hoje), `${Math.round(e.odometro).toLocaleString('pt-BR')} km`];
  if (e.tipo === 'abastecimento') {
    const a = e.raw as Abastecimento;
    partes.push(`${Number(a.litros).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} L`);
  } else {
    const nomes = (e.raw as ManutencaoDetalhada).servicos?.map((s) => s.tipo_servico?.nome).filter(Boolean);
    if (nomes?.length) partes.push(nomes.join(', '));
  }
  return partes.join(' · ');
}

/** Valor curto para rótulo de gráfico: "234", "1,2 mil". */
export function valorCurto(valor: number): string {
  const v = Number(valor) || 0;
  if (v >= 1000) return `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return String(Math.round(v));
}
