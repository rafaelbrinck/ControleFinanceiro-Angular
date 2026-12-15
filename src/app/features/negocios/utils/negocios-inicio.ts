/**
 * Cálculos do Início do Negócios. Funções puras: recebem as listas já
 * carregadas (transações e orçamentos do usuário logado) e não acessam o banco.
 */

export interface MesRef {
  ano: number;
  /** 0 = janeiro */
  mes: number;
}

export interface TransacaoResumo {
  id?: number;
  nome?: string;
  valor?: number | string;
  tipo?: string;
  cat?: string;
  data?: Date | string;
}

export interface OrcamentoResumo {
  status?: string;
  valor?: number | string;
  dt_boleto?: Date | string;
  created_at?: Date | string;
  updated_at?: Date | string;
}

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export function mesAtual(agora = new Date()): MesRef {
  return { ano: agora.getFullYear(), mes: agora.getMonth() };
}

export function somarMes(ref: MesRef, delta: number): MesRef {
  const d = new Date(ref.ano, ref.mes + delta, 1);
  return { ano: d.getFullYear(), mes: d.getMonth() };
}

export function rotuloMes(ref: MesRef): string {
  return `${MESES[ref.mes]} de ${ref.ano}`;
}

export function mesmoMes(a: MesRef, b: MesRef): boolean {
  return a.ano === b.ano && a.mes === b.mes;
}

/**
 * Converte a data do banco para Date local. "AAAA-MM-DD" (ou meia-noite UTC)
 * é tratado como dia local: o `new Date` padrão leria como UTC e, no Brasil,
 * cairia no dia anterior.
 */
export function dataLocal(valor?: Date | string | null): Date | null {
  if (!valor) return null;
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor;
  // Também aceita meia-noite UTC exata: é como um dia escolhido no calendário
  // volta de uma coluna timestamp — sem isso, no Brasil, viraria o dia anterior.
  const soData = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]00:00:00(?:\.0+)?(?:Z|\+00(?::?00)?))?$/.exec(valor);
  const d = soData ? new Date(+soData[1]!, +soData[2]! - 1, +soData[3]!) : new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function noMes(valor: Date | string | undefined | null, ref: MesRef): boolean {
  const d = dataLocal(valor);
  return !!d && d.getFullYear() === ref.ano && d.getMonth() === ref.mes;
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export interface ResumoCaixa {
  entradas: number;
  saidas: number;
  saldo: number;
  quantidade: number;
}

/** Mesmo critério do Extrato: soma as transações do mês por tipo. */
export function resumoCaixa(transacoes: readonly TransacaoResumo[], ref: MesRef): ResumoCaixa {
  let entradas = 0;
  let saidas = 0;
  let quantidade = 0;
  for (const t of transacoes) {
    if (!noMes(t.data, ref)) continue;
    quantidade++;
    if (t.tipo === 'Entrada') entradas += num(t.valor);
    else if (t.tipo === 'Saida') saidas += num(t.valor);
  }
  return { entradas, saidas, saldo: entradas - saidas, quantidade };
}

export interface GastoCategoria {
  nome: string;
  valor: number;
  /** 0–100, relativo à maior categoria. */
  proporcao: number;
}

/** Saídas do mês agrupadas por categoria, da maior para a menor. */
export function gastosPorCategoria(
  transacoes: readonly TransacaoResumo[],
  ref: MesRef,
  limite = 5,
): GastoCategoria[] {
  const mapa = new Map<string, number>();
  for (const t of transacoes) {
    if (t.tipo !== 'Saida' || !noMes(t.data, ref)) continue;
    const nome = t.cat?.trim() || 'Sem categoria';
    mapa.set(nome, (mapa.get(nome) ?? 0) + num(t.valor));
  }
  const ordenado = [...mapa.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const topo = ordenado.slice(0, limite);
  const resto = ordenado.slice(limite).reduce((s, [, v]) => s + v, 0);
  if (resto > 0) topo.push(['Outras', resto]);
  const maior = Math.max(...topo.map(([, v]) => v), 0);
  return topo.map(([nome, valor]) => ({ nome, valor, proporcao: maior ? Math.round((valor / maior) * 100) : 0 }));
}

/** Transações do mês, mais recentes primeiro. */
export function ultimasDoMes<T extends TransacaoResumo>(transacoes: readonly T[], ref: MesRef, limite = 5): T[] {
  return transacoes
    .filter((t) => noMes(t.data, ref))
    .sort((a, b) => (dataLocal(b.data)?.getTime() ?? 0) - (dataLocal(a.data)?.getTime() ?? 0) || (b.id ?? 0) - (a.id ?? 0))
    .slice(0, limite);
}

export interface PendenciasOrcamentos {
  emAberto: number;
  aguardando: number;
  vencidos: number;
  aReceber: number;
}

/**
 * O que pede atenção AGORA, independente do mês escolhido: orçamentos em
 * aberto, aguardando pagamento, boletos vencidos e o total a receber.
 */
export function pendenciasOrcamentos(orcamentos: readonly OrcamentoResumo[], hoje = new Date()): PendenciasOrcamentos {
  const inicioHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime();
  let emAberto = 0;
  let aguardando = 0;
  let vencidos = 0;
  let aReceber = 0;
  for (const o of orcamentos) {
    if (o.status === 'Aberto') {
      emAberto++;
      aReceber += num(o.valor);
    } else if (o.status === 'Aguardando Pagamento') {
      aguardando++;
      aReceber += num(o.valor);
      const venc = dataLocal(o.dt_boleto);
      if (venc && venc.getTime() < inicioHoje) vencidos++;
    }
  }
  return { emAberto, aguardando, vencidos, aReceber };
}

export interface VendasMes {
  quantidade: number;
  total: number;
  ticketMedio: number;
}

/** Orçamentos finalizados no mês (pela data da última atualização). */
export function vendasDoMes(orcamentos: readonly OrcamentoResumo[], ref: MesRef): VendasMes {
  const doMes = orcamentos.filter((o) => o.status === 'Finalizado' && noMes(o.updated_at ?? o.created_at, ref));
  const total = doMes.reduce((s, o) => s + num(o.valor), 0);
  return { quantidade: doMes.length, total, ticketMedio: doMes.length ? total / doMes.length : 0 };
}

/** Primeiro e último dia do mês em "AAAA-MM-DD" (para os gráficos). */
export function intervaloDoMes(ref: MesRef): { inicio: string; fim: string } {
  const p = (n: number) => String(n).padStart(2, '0');
  const ultimo = new Date(ref.ano, ref.mes + 1, 0).getDate();
  return { inicio: `${ref.ano}-${p(ref.mes + 1)}-01`, fim: `${ref.ano}-${p(ref.mes + 1)}-${p(ultimo)}` };
}
