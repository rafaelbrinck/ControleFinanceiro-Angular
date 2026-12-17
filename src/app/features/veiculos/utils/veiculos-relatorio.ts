import {
  Abastecimento,
  EventoTimeline,
  GastoPorCategoria,
  ManutencaoDetalhada,
  RelatorioManutencao,
  RelatorioVeiculo,
} from '@app/shared/models/veiculo';
import { calcularTrechosConsumo, montarRelatorioCombustivel } from './veiculos-consumo';
import { MesRef, rotuloMes, somarMes } from './vei-mes';

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Histórico completo de um veículo (tudo que já foi lançado). */
export interface HistoricoVeiculo {
  abastecimentos: Abastecimento[];
  manutencoes: ManutencaoDetalhada[];
}

/** "2026-11" do mês de referência (mes 0–11). */
export function prefixoMes(ref: MesRef): string {
  return `${ref.ano}-${String(ref.mes + 1).padStart(2, '0')}`;
}

/** Primeiro e último dia do mês ("AAAA-MM-DD"). */
export function intervaloMes(ref: MesRef): { inicio: string; fim: string } {
  const ultimo = new Date(ref.ano, ref.mes + 1, 0).getDate();
  const p = prefixoMes(ref);
  return { inicio: `${p}-01`, fim: `${p}-${String(ultimo).padStart(2, '0')}` };
}

const doMes = <T extends { data: string }>(lista: readonly T[], ref: MesRef): T[] => {
  const p = prefixoMes(ref);
  return lista.filter((x) => x.data.startsWith(p));
};

/** Gasto por tipo de serviço (percentual sobre a soma dos serviços). */
export function gastosPorServico(manutencoes: readonly ManutencaoDetalhada[]): RelatorioManutencao {
  const mapa = new Map<number, GastoPorCategoria>();
  let totalGasto = 0;
  let qtdServicos = 0;
  for (const m of manutencoes) {
    totalGasto += Number(m.valor_total) || 0;
    for (const s of m.servicos ?? []) {
      qtdServicos += 1;
      const id = Number(s.id_tipo_servico);
      const valor = Number(s.valor_servico) || 0;
      const atual = mapa.get(id);
      if (atual) {
        atual.total += valor;
        atual.quantidade += 1;
      } else {
        mapa.set(id, { id_tipo_servico: id, nome: s.tipo_servico?.nome || 'Outros', total: valor, percentual: 0, quantidade: 1 });
      }
    }
  }
  const soma = [...mapa.values()].reduce((s, c) => s + c.total, 0);
  const porCategoria = [...mapa.values()]
    .map((c) => ({ ...c, percentual: soma > 0 ? (c.total / soma) * 100 : 0 }))
    .sort((a, b) => b.total - a.total);
  return { totalGasto, qtdServicos, qtdManutencoes: manutencoes.length, porCategoria };
}

/** Relatório de um mês a partir do histórico completo (consumo usa os trechos que terminam no mês). */
export function relatorioDoMes(h: HistoricoVeiculo, ref: MesRef): RelatorioVeiculo {
  const { inicio, fim } = intervaloMes(ref);
  const combustivel = montarRelatorioCombustivel(h.abastecimentos, doMes(h.abastecimentos, ref), inicio, fim);
  const manutencao = gastosPorServico(doMes(h.manutencoes, ref));
  return { combustivel, manutencao, totalGeral: combustivel.totalGasto + manutencao.totalGasto };
}

export interface MesEvolucao {
  ref: MesRef;
  rotulo: string;
  combustivel: number;
  manutencao: number;
  total: number;
  /** km/L dos trechos que terminaram no mês (null sem trecho). */
  consumoKmL: number | null;
}

/** Últimos `n` meses até `ref` (o mais antigo primeiro). */
export function evolucaoMensal(h: HistoricoVeiculo, ref: MesRef, n = 6): MesEvolucao[] {
  const trechos = calcularTrechosConsumo(h.abastecimentos);
  const meses: MesEvolucao[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const r = somarMes(ref, -i);
    const p = prefixoMes(r);
    const soma = <T>(lista: readonly T[], valor: (x: T) => number) => lista.reduce((s, x) => s + (valor(x) || 0), 0);
    const combustivel = soma(doMes(h.abastecimentos, r), (a) => Number(a.valor_total));
    const manutencao = soma(doMes(h.manutencoes, r), (m) => Number(m.valor_total));
    const doPeriodo = trechos.filter((t) => t.ate.startsWith(p));
    const km = soma(doPeriodo, (t) => t.km);
    const litros = soma(doPeriodo, (t) => t.litros);
    meses.push({
      ref: r,
      rotulo: MESES_CURTOS[r.mes],
      combustivel,
      manutencao,
      total: combustivel + manutencao,
      consumoKmL: litros > 0 ? km / litros : null,
    });
  }
  return meses;
}

/** Média de km/L do histórico inteiro (todos os trechos medidos). */
export function consumoGeral(h: HistoricoVeiculo): number | null {
  const trechos = calcularTrechosConsumo(h.abastecimentos);
  const litros = trechos.reduce((s, t) => s + t.litros, 0);
  return litros > 0 ? trechos.reduce((s, t) => s + t.km, 0) / litros : null;
}

// ── Histórico (lista) ──────────────────────────────────────

export type FiltroHistorico = 'todos' | 'abastecimento' | 'manutencao';

export function eventoDeAbastecimento(a: Abastecimento): EventoTimeline {
  return {
    id: `abs-${a.id}`,
    tipo: 'abastecimento',
    data: a.data.slice(0, 10),
    odometro: a.odometro,
    valor_total: a.valor_total,
    titulo: a.completou_tanque ? 'Tanque cheio' : 'Abastecimento',
    refId: a.id,
    raw: a,
  };
}

export function eventoDeManutencao(m: ManutencaoDetalhada): EventoTimeline {
  return {
    id: `man-${m.id}`,
    tipo: 'manutencao',
    data: m.data.slice(0, 10),
    odometro: m.odometro,
    valor_total: m.valor_total,
    titulo: 'Manutenção',
    refId: m.id,
    raw: m,
  };
}

/** Lançamentos do mais novo para o mais antigo (mesma data: maior km primeiro). */
export function eventosDoHistorico(h: HistoricoVeiculo, filtro: FiltroHistorico = 'todos'): EventoTimeline[] {
  const eventos = [
    ...(filtro === 'manutencao' ? [] : h.abastecimentos.map(eventoDeAbastecimento)),
    ...(filtro === 'abastecimento' ? [] : h.manutencoes.map(eventoDeManutencao)),
  ];
  return eventos.sort((a, b) => b.data.localeCompare(a.data) || b.odometro - a.odometro);
}

export interface GrupoMes {
  chave: string;
  rotulo: string;
  total: number;
  itens: EventoTimeline[];
}

/** Agrupa lançamentos (já ordenados) por mês, com o total de cada mês. */
export function agruparPorMes(eventos: readonly EventoTimeline[]): GrupoMes[] {
  const grupos: GrupoMes[] = [];
  for (const e of eventos) {
    const chave = e.data.slice(0, 7);
    let g = grupos[grupos.length - 1];
    if (!g || g.chave !== chave) {
      const [ano, mes] = chave.split('-').map(Number);
      g = { chave, rotulo: rotuloMes({ ano, mes: mes - 1 }), total: 0, itens: [] };
      grupos.push(g);
    }
    g.itens.push(e);
    g.total += e.valor_total;
  }
  return grupos;
}
