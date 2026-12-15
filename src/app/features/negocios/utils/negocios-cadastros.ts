/**
 * Regras dos cadastros do Negócios (clientes, produtos, fornecedores).
 * Funções puras: não acessam o banco nem a tela.
 */
import { normalizar } from './negocios-extrato';

export const soDigitos = (texto?: string | number | null) => String(texto ?? '').replace(/\D/g, '');

// ---------- Máscaras ----------

/** (11) 98765-4321 ou (11) 4000-0000. Tira o 55 do começo se vier colado. */
export function mascaraTelefone(texto?: string | null): string {
  let d = soDigitos(texto);
  if (d.startsWith('55') && d.length > 11) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  const ddd = d.slice(0, 2);
  const resto = d.slice(2);
  if (resto.length <= 4) return `(${ddd}) ${resto}`;
  const corte = resto.length === 9 ? 5 : 4;
  return `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`;
}

/** CPF (11 dígitos) ou CNPJ (14 dígitos), conforme o tamanho. */
export function mascaraCpfCnpj(texto?: string | null): string {
  const d = soDigitos(texto).slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
  }
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

export function mascaraCep(texto?: string | null): string {
  const d = soDigitos(texto).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

/** Guarda como "@usuario", minúsculo e sem espaços (como já era salvo). */
export function normalizarInstagram(texto?: string | null): string {
  const u = String(texto ?? '').replace(/\s/g, '').replace(/^@+/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '').toLowerCase();
  return u ? `@${u}` : '';
}

// ---------- Links ----------

/** Link do WhatsApp (Brasil). Null se o número não tiver DDD + número. */
export function linkWhatsApp(telefone?: string | null): string | null {
  let d = soDigitos(telefone);
  if (d.startsWith('55') && d.length > 11) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? `https://wa.me/55${d}` : null;
}

export function linkInstagram(usuario?: string | null): string | null {
  const u = normalizarInstagram(usuario).slice(1);
  return u ? `https://instagram.com/${encodeURIComponent(u)}` : null;
}

export function iniciais(nome?: string | null): string {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  const primeira = partes[0]![0]!;
  const ultima = partes.length > 1 ? partes[partes.length - 1]![0]! : '';
  return (primeira + ultima).toUpperCase();
}

// ---------- Busca ----------

/** Busca sem acento no texto e, se o termo tiver números, nos dígitos (telefone, CPF). */
export function combinaBusca(termo: string, textos: (string | null | undefined)[], numeros: (string | null | undefined)[] = []): boolean {
  const t = normalizar(termo);
  if (!t) return true;
  if (textos.some((x) => normalizar(x ?? '').includes(t))) return true;
  const d = soDigitos(termo);
  return d.length >= 3 && numeros.some((x) => soDigitos(x).includes(d));
}

// ---------- Validação ----------

export interface ClienteForm {
  nome: string;
  telefone: string;
  cpf: string;
  cep: string;
}

export function errosCliente(c: ClienteForm): Partial<Record<keyof ClienteForm, string>> {
  const e: Partial<Record<keyof ClienteForm, string>> = {};
  if (!c.nome.trim()) e.nome = 'Informe o nome do cliente.';
  const tel = soDigitos(c.telefone).length;
  if (tel && tel !== 10 && tel !== 11) e.telefone = 'Use DDD + número (10 ou 11 dígitos).';
  const doc = soDigitos(c.cpf).length;
  if (doc && doc !== 11 && doc !== 14) e.cpf = 'CPF tem 11 dígitos; CNPJ, 14.';
  const cep = soDigitos(c.cep).length;
  if (cep && cep !== 8) e.cep = 'O CEP tem 8 dígitos.';
  return e;
}

export interface VariacaoForm {
  id?: number;
  variacao: string;
  valor: number;
}

export interface ProdutoForm {
  nome: string;
  categoria: number | null;
  comVariacoes: boolean;
  valor: number;
  variacoes: VariacaoForm[];
}

export function errosProduto(p: ProdutoForm): { nome?: string; categoria?: string; valor?: string; variacoes?: string } {
  const e: { nome?: string; categoria?: string; valor?: string; variacoes?: string } = {};
  if (!p.nome.trim()) e.nome = 'Informe o nome do produto.';
  if (!p.categoria) e.categoria = 'Escolha uma categoria.';
  if (p.comVariacoes) {
    if (!p.variacoes.length) e.variacoes = 'Adicione pelo menos uma opção.';
    else if (p.variacoes.some((v) => !(v.valor > 0))) e.variacoes = 'Toda opção precisa de um preço maior que zero.';
    else if (p.variacoes.filter((v) => !v.variacao.trim()).length > 1) e.variacoes = 'Dê nome às opções para diferenciá-las.';
  } else if (!(p.valor > 0)) {
    e.valor = 'Informe um preço maior que zero.';
  }
  return e;
}

// ---------- Resumos ----------

/** Menor e maior preço do produto (das opções, se houver). */
export function faixaPreco(p: { valor?: number | string | null; variacoes?: { valor?: number | string | null }[] }): { min: number; max: number } {
  const valores = (p.variacoes?.length ? p.variacoes.map((v) => Number(v.valor) || 0) : [Number(p.valor) || 0]);
  return { min: Math.min(...valores), max: Math.max(...valores) };
}

export interface HistoricoCliente {
  pedidos: number;
  totalPago: number;
  ultimo: Date | null;
}

export function historicoCliente(orcamentos: readonly { status?: string; valor?: number | string; created_at?: Date | string }[]): HistoricoCliente {
  let totalPago = 0;
  let ultimo: Date | null = null;
  for (const o of orcamentos) {
    if (o.status === 'Finalizado') totalPago += Number(o.valor) || 0;
    const d = o.created_at ? new Date(o.created_at) : null;
    if (d && !Number.isNaN(d.getTime()) && (!ultimo || d > ultimo)) ultimo = d;
  }
  return { pedidos: orcamentos.length, totalPago, ultimo };
}

/** Total de saídas e quantidade de compras por fornecedor. */
export function gastosPorFornecedor(
  transacoes: readonly { fornecedor_id?: number | null; tipo?: string; valor?: number | string }[],
): Map<number, { total: number; compras: number }> {
  const mapa = new Map<number, { total: number; compras: number }>();
  for (const t of transacoes) {
    if (t.tipo !== 'Saida' || t.fornecedor_id == null) continue;
    const atual = mapa.get(t.fornecedor_id) ?? { total: 0, compras: 0 };
    atual.total += Number(t.valor) || 0;
    atual.compras++;
    mapa.set(t.fornecedor_id, atual);
  }
  return mapa;
}
