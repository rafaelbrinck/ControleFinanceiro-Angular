/**
 * Regras de Vendas do Negócios (novo orçamento, lista e recibo).
 * Funções puras: não acessam o banco nem a tela.
 */
import { normalizar } from './negocios-extrato';
import { MesRef, dataLocal, noMes } from './negocios-inicio';

// ---------- Carrinho ----------

export interface ItemCarrinho {
  id?: number;
  nome?: string;
  quantidade: number;
  valor: number;
  qtd_gancho?: number;
}

/** Taxa da maquininha no crédito parcelado (4,98% + 8,66%). */
export const TAXA_CREDITO = 4.98 + 8.66;
export const PARCELAS = 5;

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Cada item é identificado pelo nome (produto + variação), como já era salvo. */
export function adicionarItem(itens: readonly ItemCarrinho[], novo: ItemCarrinho): ItemCarrinho[] {
  const i = itens.findIndex((p) => p.nome === novo.nome);
  if (i < 0) return [...itens, { ...novo, quantidade: Math.max(1, novo.quantidade || 1) }];
  return itens.map((p, j) => (j === i ? { ...p, quantidade: p.quantidade + 1 } : p));
}

/** Soma `delta` à quantidade; chegando a zero, o item sai do carrinho. */
export function alterarQuantidade(itens: readonly ItemCarrinho[], nome: string | undefined, delta: number): ItemCarrinho[] {
  return itens
    .map((p) => (p.nome === nome ? { ...p, quantidade: p.quantidade + delta } : p))
    .filter((p) => p.quantidade > 0);
}

export function totalItens(itens: readonly ItemCarrinho[]): number {
  return itens.reduce((s, p) => s + num(p.quantidade), 0);
}

export function subtotalItens(itens: readonly ItemCarrinho[]): number {
  return itens.reduce((s, p) => s + num(p.quantidade) * num(p.valor), 0);
}

export function totalGanchos(itens: readonly { quantidade: number; qtd_gancho?: number }[]): number {
  return itens.reduce((s, p) => s + num(p.qtd_gancho) * num(p.quantidade), 0);
}

export type TipoDesconto = 'valor' | 'porcentagem';

export interface Totais {
  subtotal: number;
  desconto: number;
  frete: number;
  /** À vista (Pix/dinheiro). Nunca negativo. */
  total: number;
  /** No crédito, com a taxa repassada. */
  totalCredito: number;
  parcela: number;
}

export function calcularTotais(
  itens: readonly ItemCarrinho[],
  frete: number,
  tipoDesconto: TipoDesconto,
  desconto: number,
): Totais {
  const subtotal = subtotalItens(itens);
  const porc = Math.min(100, Math.max(0, num(desconto)));
  const valorDesconto = tipoDesconto === 'valor' ? Math.max(0, num(desconto)) : subtotal * (porc / 100);
  const f = Math.max(0, num(frete));
  const base = subtotal - valorDesconto + f;
  const total = Math.max(0, base);
  const totalCredito = Math.max(0, base / (1 - TAXA_CREDITO / 100));
  return { subtotal, desconto: valorDesconto, frete: f, total, totalCredito, parcela: totalCredito / PARCELAS };
}

// ---------- Lista ----------

export type StatusOrcamento = 'Aberto' | 'Aguardando Pagamento' | 'Finalizado' | 'Cancelado';
export type FiltroStatus = 'todos' | StatusOrcamento;

export const STATUS_INFO: Record<StatusOrcamento, { rotulo: string; icone: string; tom: string }> = {
  Aberto: { rotulo: 'Em aberto', icone: 'bi-clock', tom: 'aberto' },
  'Aguardando Pagamento': { rotulo: 'Aguardando', icone: 'bi-hourglass-split', tom: 'aguardando' },
  Finalizado: { rotulo: 'Pago', icone: 'bi-check-circle', tom: 'pago' },
  Cancelado: { rotulo: 'Cancelado', icone: 'bi-x-circle', tom: 'cancelado' },
};

export interface OrcamentoLista {
  id?: number;
  status?: string;
  valor?: number | string;
  formaPagamento?: string;
  dt_boleto?: Date | string;
  created_at?: Date | string;
  cliente?: { nome?: string; telefone?: string };
  produtos?: { nome?: string }[];
}

function inicioDoDia(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Boleto aguardando pagamento com vencimento antes de hoje. */
export function boletoVencido(o: OrcamentoLista, hoje = new Date()): boolean {
  if (o.status !== 'Aguardando Pagamento') return false;
  const venc = dataLocal(o.dt_boleto);
  return !!venc && venc.getTime() < inicioDoDia(hoje);
}

/** Pendentes (em aberto / aguardando) aparecem de todos os meses; os demais, do mês escolhido. */
export function statusIgnoraMes(status: FiltroStatus): boolean {
  return status === 'Aberto' || status === 'Aguardando Pagamento';
}

export function filtrarOrcamentos<T extends OrcamentoLista>(
  lista: readonly T[],
  filtro: { mes: MesRef; status: FiltroStatus; busca: string },
): T[] {
  const termo = normalizar(filtro.busca.replace(/^#/, ''));
  return lista.filter((o) => {
    if (filtro.status !== 'todos' && o.status !== filtro.status) return false;
    if (!statusIgnoraMes(filtro.status) && !noMes(o.created_at, filtro.mes)) return false;
    if (!termo) return true;
    const texto = [String(o.id ?? ''), o.cliente?.nome ?? '', ...(o.produtos ?? []).map((p) => p.nome ?? '')].join(' ');
    return normalizar(texto).includes(termo);
  });
}

export interface ResumoVendas {
  emAberto: number;
  aReceber: number;
  vendido: number;
}

/** Valores do mês: em aberto, aguardando pagamento e pagos (pela data de criação). */
export function resumoVendasMes(lista: readonly OrcamentoLista[], mes: MesRef): ResumoVendas {
  const r = { emAberto: 0, aReceber: 0, vendido: 0 };
  for (const o of lista) {
    if (!noMes(o.created_at, mes)) continue;
    if (o.status === 'Aberto') r.emAberto += num(o.valor);
    else if (o.status === 'Aguardando Pagamento') r.aReceber += num(o.valor);
    else if (o.status === 'Finalizado') r.vendido += num(o.valor);
  }
  return r;
}

export function contarPorStatus(lista: readonly OrcamentoLista[], mes: MesRef): Record<FiltroStatus, number> {
  const c: Record<FiltroStatus, number> = { todos: 0, Aberto: 0, 'Aguardando Pagamento': 0, Finalizado: 0, Cancelado: 0 };
  for (const o of lista) {
    const status = o.status as StatusOrcamento;
    if (!(status in STATUS_INFO)) continue;
    if (statusIgnoraMes(status) || noMes(o.created_at, mes)) c[status]++;
    if (noMes(o.created_at, mes)) c.todos++;
  }
  return c;
}

// ---------- Finalizar / cancelar ----------

export type FormaPagamento = 'Pix' | 'Dinheiro' | 'Crédito' | 'Boleto';
export const FORMAS_PAGAMENTO: FormaPagamento[] = ['Pix', 'Crédito', 'Dinheiro', 'Boleto'];

export interface PedidoFinalizar {
  status?: string;
  formaPagamento?: string | null;
  dt_boleto?: Date | string | null;
}

/**
 * O que falta para finalizar. Devolve a mensagem do problema, ou null se
 * pode seguir. Boleto vencendo hoje é aceito (antes era recusado por fuso).
 */
export function problemaAoFinalizar(o: PedidoFinalizar, hoje = new Date()): string | null {
  if (o.status === 'Finalizado') return 'Este orçamento já foi pago.';
  if (o.status === 'Cancelado') return 'Este orçamento foi cancelado.';
  if (o.status === 'Aguardando Pagamento') return null;
  if (!o.formaPagamento) return 'Escolha a forma de pagamento.';
  if (o.formaPagamento === 'Boleto') {
    const venc = dataLocal(o.dt_boleto ?? null);
    if (!venc) return 'Informe a data de vencimento do boleto.';
    if (venc.getTime() < inicioDoDia(hoje)) return 'A data do boleto já passou.';
  }
  return null;
}

/** Boleto primeiro vai para "Aguardando Pagamento"; o resto vira pago. */
export function proximoStatus(o: PedidoFinalizar): StatusOrcamento {
  return o.formaPagamento === 'Boleto' && o.status !== 'Aguardando Pagamento' ? 'Aguardando Pagamento' : 'Finalizado';
}

export function podeCancelar(o: { status?: string }): boolean {
  return o.status === 'Aberto' || o.status === 'Aguardando Pagamento';
}
