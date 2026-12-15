/** Cardápio da semana: regras puras (datas, totais, cópias, lista de compras). */
import { AlimentoEntrada, CatalogoAlimento, TipoRefeicao } from '@app/shared/models/dieta';
import { REFEICOES, dataNaRefeicao, deslocarDia } from './dieta-alimentacao';
import { calcularPorQuantidade, descreverQuantidade, formatarNumero, normalizarNomeAlimento } from './dieta-catalogo';
import { chaveDiaLocal, inicioSemanaLocal } from './dieta-datas';

/** Linha de `dieta_cardapio`. */
export interface CardapioItem {
  id: string;
  dia: string;
  tipo_refeicao: TipoRefeicao;
  id_catalogo: string | null;
  nome: string;
  unidade: 'g' | 'ml';
  gramas: number;
  quantidade: string | null;
  calorias: number;
  proteinas: number | null;
  carboidratos: number | null;
  gorduras: number | null;
  created_at: string;
}

/** O que se grava (sem id/created_at). */
export type CardapioEntrada = Omit<CardapioItem, 'id' | 'created_at'>;

export const CARDAPIO_ITENS_POR_REFEICAO = 20;
const DIAS_CURTOS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] as const;
const fmtDiaMes = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });

const doIso = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 12);
};

/** Segunda-feira (yyyy-MM-dd) da semana que contém o dia. */
export function segundaDe(dia: string): string {
  return chaveDiaLocal(inicioSemanaLocal(doIso(dia)));
}

/** Os 7 dias da semana que começa na segunda dada. */
export function diasDaSemana(segunda: string): { dia: string; curto: string; numero: number }[] {
  return DIAS_CURTOS.map((curto, i) => {
    const dia = deslocarDia(segunda, i);
    return { dia, curto, numero: doIso(dia).getDate() };
  });
}

/** "14 dez – 20 dez" */
export function rotuloSemana(segunda: string): string {
  const limpar = (s: string) => s.replace(/\./g, '').replace(' de ', ' ');
  return `${limpar(fmtDiaMes.format(doIso(segunda)))} – ${limpar(fmtDiaMes.format(doIso(deslocarDia(segunda, 6))))}`;
}

/** Item do catálogo + quantidade → o que se grava no cardápio. */
export function entradaDoCatalogo(
  item: CatalogoAlimento,
  gramas: number,
  porcoes: number | null,
  dia: string,
  tipo: TipoRefeicao,
): CardapioEntrada {
  const v = calcularPorQuantidade(item, gramas);
  return {
    dia,
    tipo_refeicao: tipo,
    id_catalogo: item.id,
    nome: item.nome,
    unidade: item.unidade,
    gramas,
    quantidade: descreverQuantidade(item, gramas, porcoes),
    ...v,
  };
}

export interface TotaisPlanejados {
  calorias: number;
  proteinas: number;
  itens: number;
}

export function totalizarPlano(itens: CardapioItem[]): TotaisPlanejados {
  return {
    calorias: itens.reduce((s, i) => s + (Number(i.calorias) || 0), 0),
    proteinas: Math.round(itens.reduce((s, i) => s + (Number(i.proteinas) || 0), 0) * 10) / 10,
    itens: itens.length,
  };
}

export interface RefeicaoPlanejada {
  tipo: TipoRefeicao;
  rotulo: string;
  icone: string;
  itens: CardapioItem[];
  calorias: number;
}

/** Itens de um dia agrupados nas 5 refeições (sempre as 5, na ordem do dia). */
export function refeicoesDoDia(itens: CardapioItem[], dia: string): RefeicaoPlanejada[] {
  const doDia = itens.filter((i) => i.dia === dia);
  return REFEICOES.map((r) => {
    const lista = doDia
      .filter((i) => i.tipo_refeicao === r.codigo)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    return { tipo: r.codigo, rotulo: r.rotulo, icone: r.icone, itens: lista, calorias: totalizarPlano(lista).calorias };
  });
}

/** Copia os itens de um dia para outro (mesmas refeições e quantidades). */
export function copiarDia(itens: CardapioItem[], de: string, para: string): CardapioEntrada[] {
  return itens.filter((i) => i.dia === de).map((i) => ({ ...semId(i), dia: para }));
}

/** Copia uma semana inteira: cada dia vai para o mesmo dia da semana de destino. */
export function copiarSemana(itens: CardapioItem[], segundaOrigem: string, segundaDestino: string): CardapioEntrada[] {
  const dias = diasDaSemana(segundaOrigem).map((d) => d.dia);
  return itens
    .filter((i) => dias.includes(i.dia))
    .map((i) => ({ ...semId(i), dia: deslocarDia(segundaDestino, dias.indexOf(i.dia)) }));
}

function semId(i: CardapioItem): CardapioEntrada {
  const { id: _id, created_at: _c, ...resto } = i;
  return resto;
}

/** Só dá para marcar "Comi isto" em hoje ou dias que já passaram. */
export function podeMarcarComido(dia: string, agora: Date = new Date()): boolean {
  return dia <= chaveDiaLocal(agora);
}

/**
 * "Comi isto": a refeição planejada vira lançamentos na Alimentação, no horário
 * típico da refeição (ou agora, se esse horário ainda não chegou).
 */
export function paraAlimentacao(itens: CardapioItem[], dia: string, tipo: TipoRefeicao, agora: Date = new Date()): AlimentoEntrada[] {
  const horario = dataNaRefeicao(dia, tipo);
  const quando = horario.getTime() > agora.getTime() ? agora : horario;
  return itens.map((i) => ({
    tipo,
    nome: i.nome,
    quantidade: i.quantidade,
    calorias: Number(i.calorias),
    proteinas: i.proteinas,
    carboidratos: i.carboidratos,
    gorduras: i.gorduras,
    dataRegistro: new Date(quando),
    idCatalogo: i.id_catalogo,
    gramas: i.gramas,
  }));
}

/** 450 g → "450 g"; 1250 g → "1,25 kg"; 1500 ml → "1,5 L" */
export function formatarQuantidadeCompra(total: number, unidade: 'g' | 'ml'): string {
  if (total >= 1000) {
    const v = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(total / 1000);
    return `${v} ${unidade === 'g' ? 'kg' : 'L'}`;
  }
  return `${formatarNumero(Math.round(total))} ${unidade}`;
}

export interface ItemCompraGerado {
  nome: string;
  quantidade: string;
  /** Quantas vezes aparece no cardápio da semana. */
  vezes: number;
}

/**
 * Soma a semana inteira por alimento (mesmo item do catálogo ou mesmo nome),
 * em ordem alfabética, para virar a lista de compras.
 */
export function listaDoCardapio(itens: CardapioItem[], segunda: string): ItemCompraGerado[] {
  const dias = new Set(diasDaSemana(segunda).map((d) => d.dia));
  const grupos = new Map<string, { nome: string; unidade: 'g' | 'ml'; total: number; vezes: number }>();
  for (const i of itens) {
    if (!dias.has(i.dia)) continue;
    const chave = `${i.id_catalogo ?? normalizarNomeAlimento(i.nome)}|${i.unidade}`;
    const g = grupos.get(chave) ?? { nome: i.nome.trim(), unidade: i.unidade, total: 0, vezes: 0 };
    g.total += Number(i.gramas) || 0;
    g.vezes += 1;
    grupos.set(chave, g);
  }
  return [...grupos.values()]
    .map((g) => ({ nome: g.nome.slice(0, 80), quantidade: formatarQuantidadeCompra(g.total, g.unidade), vezes: g.vezes }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
