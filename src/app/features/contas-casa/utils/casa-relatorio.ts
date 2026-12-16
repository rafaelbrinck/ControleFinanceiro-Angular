import { MesRef, somarMes } from './casa-mes';

/** O mínimo de uma conta que os relatórios usam. */
export interface ContaRelatorio {
  valor: number;
  pago: boolean;
  pago_por?: number | string | null;
  data_vencimento: string;
  id_categoria?: number | string | null;
  categoria?: { nome?: string | null; cor?: string | null } | null;
}

export interface PessoaAcerto {
  id: number;
  nome: string;
  /** Quanto essa pessoa pagou de contas no mês. */
  pagou: number;
  /** A parte dela no que já foi pago. */
  parte: number;
  /** pagou − parte: positivo = tem a receber; negativo = deve. */
  saldo: number;
}

export interface Transferencia {
  de: string;
  para: string;
  valor: number;
}

export interface Acerto {
  totalPago: number;
  emAberto: number;
  pessoas: PessoaAcerto[];
  transferencias: Transferencia[];
}

const centavos = (v: unknown) => Math.round((Number(v) || 0) * 100);
const reais = (c: number) => c / 100;

/**
 * Acerto de contas do mês: só entra o que já foi pago (o que está em aberto
 * ainda não saiu do bolso de ninguém). Divisão igual entre os membros; quem
 * pagou e não é mais membro entra só como credor. Contas em centavos para
 * não sobrar nem faltar 1 centavo.
 */
export function acertoDeContas(contas: readonly ContaRelatorio[], membros: readonly { id: number; nome: string }[]): Acerto {
  const pagoPor = new Map<number, number>();
  let total = 0;
  let aberto = 0;
  for (const c of contas) {
    const v = centavos(c.valor);
    if (!c.pago) {
      aberto += v;
      continue;
    }
    total += v;
    const id = Number(c.pago_por);
    if (c.pago_por != null && Number.isFinite(id)) pagoPor.set(id, (pagoPor.get(id) ?? 0) + v);
  }

  // Pago sem "quem pagou": a casa pagou; divide sem gerar crédito para ninguém.
  const n = membros.length;
  const base = n ? Math.floor(total / n) : 0;
  const sobra = n ? total - base * n : 0;
  const pessoas = membros.map((m, i) => {
    const pagou = pagoPor.get(m.id) ?? 0;
    const parte = base + (i < sobra ? 1 : 0);
    return { id: m.id, nome: m.nome, pagou, parte };
  });
  const ids = new Set(membros.map((m) => m.id));
  for (const [id, pagou] of pagoPor) {
    if (!ids.has(id)) pessoas.push({ id, nome: 'Quem saiu da família', pagou, parte: 0 });
  }
  // Pagamentos sem dono: ninguém recebe por eles, então a dívida some proporcionalmente.
  const semDono = total - [...pagoPor.values()].reduce((s, v) => s + v, 0);
  const comSaldo = pessoas.map((p) => ({ ...p, saldo: p.pagou - p.parte }));
  if (semDono > 0) ajustarSemDono(comSaldo, semDono);

  return {
    totalPago: reais(total),
    emAberto: reais(aberto),
    pessoas: comSaldo
      .map((p) => ({ ...p, pagou: reais(p.pagou), parte: reais(p.parte), saldo: reais(p.saldo) }))
      .sort((a, b) => b.saldo - a.saldo),
    transferencias: quemPagaQuem(comSaldo),
  };
}

/** Tira dos devedores (do maior para o menor) o que foi pago sem dono. */
function ajustarSemDono(pessoas: { saldo: number }[], semDono: number): void {
  let resto = semDono;
  for (const p of [...pessoas].sort((a, b) => a.saldo - b.saldo)) {
    if (resto <= 0 || p.saldo >= 0) break;
    const tira = Math.min(-p.saldo, resto);
    p.saldo += tira;
    resto -= tira;
  }
}

/** Menor lista de Pix: quem mais deve paga para quem mais tem a receber. Saldos em centavos. */
export function quemPagaQuem(pessoas: readonly { nome: string; saldo: number }[]): Transferencia[] {
  const devem = pessoas.filter((p) => p.saldo < 0).map((p) => ({ nome: p.nome, v: -p.saldo })).sort((a, b) => b.v - a.v);
  const recebem = pessoas.filter((p) => p.saldo > 0).map((p) => ({ nome: p.nome, v: p.saldo })).sort((a, b) => b.v - a.v);
  const lista: Transferencia[] = [];
  let i = 0;
  let j = 0;
  while (i < devem.length && j < recebem.length) {
    const v = Math.min(devem[i].v, recebem[j].v);
    if (v > 0) lista.push({ de: devem[i].nome, para: recebem[j].nome, valor: reais(v) });
    devem[i].v -= v;
    recebem[j].v -= v;
    if (!devem[i].v) i++;
    if (!recebem[j].v) j++;
  }
  return lista;
}

export interface GastoCategoria {
  chave: string;
  nome: string;
  cor: string;
  total: number;
  /** 0–100, arredondado. */
  pct: number;
}

/** Total por categoria, do maior para o menor. */
export function gastosPorCategoria(contas: readonly ContaRelatorio[]): GastoCategoria[] {
  const mapa = new Map<string, { nome: string; cor: string; c: number }>();
  let total = 0;
  for (const conta of contas) {
    const chave = String(conta.id_categoria ?? '-');
    const v = centavos(conta.valor);
    total += v;
    const atual = mapa.get(chave);
    if (atual) atual.c += v;
    else mapa.set(chave, { nome: conta.categoria?.nome || 'Sem categoria', cor: conta.categoria?.cor || '#94a3b8', c: v });
  }
  return [...mapa.entries()]
    .map(([chave, g]) => ({ chave, nome: g.nome, cor: g.cor, total: reais(g.c), pct: total ? Math.round((g.c / total) * 100) : 0 }))
    .sort((a, b) => b.total - a.total);
}

/** "AAAA-MM" de um mês (0–11). */
export function prefixoMes(ref: MesRef): string {
  return `${ref.ano}-${String(ref.mes + 1).padStart(2, '0')}`;
}

export function contasDoMes<T extends ContaRelatorio>(contas: readonly T[], ref: MesRef): T[] {
  const p = prefixoMes(ref);
  return contas.filter((c) => String(c.data_vencimento).startsWith(p));
}

/** Os últimos `qtd` meses até `ref` (inclusive) e o intervalo de datas para buscar. */
export function ultimosMeses(ref: MesRef, qtd = 6): { meses: MesRef[]; inicio: string; fim: string } {
  const meses = Array.from({ length: qtd }, (_, i) => somarMes(ref, i - qtd + 1));
  const ultimoDia = new Date(ref.ano, ref.mes + 1, 0).getDate();
  return { meses, inicio: `${prefixoMes(meses[0])}-01`, fim: `${prefixoMes(ref)}-${String(ultimoDia).padStart(2, '0')}` };
}

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export interface TotalMes {
  ref: MesRef;
  rotulo: string;
  total: number;
  /** Altura da barra, 0–100, em relação ao maior mês. */
  altura: number;
}

export function evolucaoMensal(contas: readonly ContaRelatorio[], meses: readonly MesRef[]): TotalMes[] {
  const totais = meses.map((ref) => contasDoMes(contas, ref).reduce((s, c) => s + centavos(c.valor), 0));
  const maior = Math.max(0, ...totais);
  return meses.map((ref, i) => ({
    ref,
    rotulo: MESES_CURTOS[ref.mes],
    total: reais(totais[i]),
    altura: maior ? Math.round((totais[i] / maior) * 100) : 0,
  }));
}

/** Variação % de um mês para o outro; null quando não dá para comparar. */
export function variacao(atual: number, anterior: number): number | null {
  if (!anterior) return null;
  return Math.round(((atual - anterior) / anterior) * 100);
}
