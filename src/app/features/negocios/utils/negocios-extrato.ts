/**
 * Regras do Financeiro (Extrato, transação e cartões). Funções puras.
 */
import { MesRef, TransacaoResumo, dataLocal, noMes } from './negocios-inicio';

export type FiltroTipo = 'Todos' | 'Entrada' | 'Saida';

export interface TransacaoExtrato extends TransacaoResumo {
  categoria?: number | null;
  cartao_id?: number | null;
  cartao_nome?: string | null;
  fornecedor_nome?: string | null;
}

export interface FiltrosExtrato {
  tipo: FiltroTipo;
  busca: string;
  categoriaId: number | null;
  cartaoId: number | null;
}

export const FILTROS_VAZIOS: FiltrosExtrato = { tipo: 'Todos', busca: '', categoriaId: null, cartaoId: null };

/** Minúsculas e sem acento, para a busca achar "agua" em "Água". */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function filtrarExtrato<T extends TransacaoExtrato>(lista: readonly T[], ref: MesRef, f: FiltrosExtrato): T[] {
  const termo = normalizar(f.busca);
  return lista.filter((t) => {
    if (!noMes(t.data, ref)) return false;
    if (f.tipo !== 'Todos' && t.tipo !== f.tipo) return false;
    if (f.categoriaId !== null && t.categoria !== f.categoriaId) return false;
    if (f.cartaoId !== null && t.cartao_id !== f.cartaoId) return false;
    if (!termo) return true;
    return normalizar([t.nome, t.cat, t.cartao_nome, t.fornecedor_nome].filter(Boolean).join(' ')).includes(termo);
  });
}

export interface GrupoDia<T> {
  chave: string;
  data: Date;
  /** Entradas menos saídas do dia (considerando os filtros). */
  totalDia: number;
  itens: T[];
}

export function chaveDia(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Agrupa por dia (mais recente primeiro); dentro do dia, o último lançado primeiro. */
export function agruparPorDia<T extends TransacaoExtrato>(lista: readonly T[]): GrupoDia<T>[] {
  const grupos = new Map<string, GrupoDia<T>>();
  for (const t of lista) {
    const d = dataLocal(t.data);
    if (!d) continue;
    const chave = chaveDia(d);
    let g = grupos.get(chave);
    if (!g) {
      g = { chave, data: new Date(d.getFullYear(), d.getMonth(), d.getDate()), totalDia: 0, itens: [] };
      grupos.set(chave, g);
    }
    g.itens.push(t);
    const v = Number(t.valor) || 0;
    g.totalDia += t.tipo === 'Entrada' ? v : t.tipo === 'Saida' ? -v : 0;
  }
  const ordenados = [...grupos.values()].sort((a, b) => b.chave.localeCompare(a.chave));
  for (const g of ordenados) {
    g.itens.sort((a, b) => (dataLocal(b.data)?.getTime() ?? 0) - (dataLocal(a.data)?.getTime() ?? 0) || (b.id ?? 0) - (a.id ?? 0));
  }
  return ordenados;
}

/** "Hoje", "Ontem" ou "Seg., 14 de dezembro". */
export function rotuloDia(d: Date, hoje = new Date()): string {
  const h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime();
  const dia = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((h - dia) / 86_400_000);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Ontem';
  const t = d.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'long' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Data do banco → valor de <input type="date"> (dia local). */
export function paraInputData(valor?: Date | string | null): string {
  const d = dataLocal(valor ?? null);
  return d ? chaveDia(d) : '';
}

/** Dígitos digitados → valor em reais (máscara de centavos: "1234" → 12,34). */
export function valorDosDigitos(texto: string): number {
  const digitos = texto.replace(/\D/g, '').slice(0, 13);
  return digitos ? Number(digitos) / 100 : 0;
}

export function formatarValorCampo(valor: number): string {
  return valor ? valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
}

export interface FaturaCartao {
  gasto: number;
  disponivel: number;
  /** 0–100 (trava em 100). */
  uso: number;
  nivel: 'ok' | 'atencao' | 'alto';
}

/** Saídas do cartão no mês e quanto do limite elas usam. */
export function faturaDoCartao(
  transacoes: readonly TransacaoExtrato[],
  cartaoId: number,
  limite: number,
  ref: MesRef,
): FaturaCartao {
  const gasto = transacoes
    .filter((t) => t.cartao_id === cartaoId && t.tipo === 'Saida' && noMes(t.data, ref))
    .reduce((s, t) => s + (Number(t.valor) || 0), 0);
  const uso = limite > 0 ? Math.min(100, (gasto / limite) * 100) : 0;
  return { gasto, disponivel: limite - gasto, uso, nivel: uso >= 85 ? 'alto' : uso >= 50 ? 'atencao' : 'ok' };
}

export interface CategoriaItem {
  id?: number;
  nome?: string;
  tipo?: string;
  categoria_mae?: number | null;
}

export interface CategoriaArvore<T extends CategoriaItem> {
  categoria: T;
  filhas: T[];
}

/** Principais em ordem alfabética, cada uma com suas subcategorias. Órfãs viram principais. */
export function arvoreCategorias<T extends CategoriaItem>(lista: readonly T[], tipo?: string): CategoriaArvore<T>[] {
  const doTipo = tipo ? lista.filter((c) => c.tipo === tipo) : [...lista];
  const ids = new Set(doTipo.map((c) => c.id));
  const porNome = (a: T, b: T) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR');
  return doTipo
    .filter((c) => !c.categoria_mae || !ids.has(c.categoria_mae))
    .sort(porNome)
    .map((categoria) => ({ categoria, filhas: doTipo.filter((f) => f.categoria_mae === categoria.id).sort(porNome) }));
}

/** Primeira letra maiúscula, resto como digitado (não estraga siglas como "MEI"). */
export function capitalizar(nome: string): string {
  const t = nome.trim().replace(/\s+/g, ' ');
  return t ? t.charAt(0).toLocaleUpperCase('pt-BR') + t.slice(1) : '';
}
