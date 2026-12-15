import { CatalogoAlimento, CatalogoEntrada, CategoriaCatalogo } from '@app/shared/models/dieta';

export const CATEGORIAS_CATALOGO: readonly { codigo: CategoriaCatalogo; rotulo: string }[] = [
  { codigo: 'cereais', rotulo: 'Cereais, pães e tubérculos' },
  { codigo: 'leguminosas', rotulo: 'Feijões e leguminosas' },
  { codigo: 'carnes', rotulo: 'Carnes' },
  { codigo: 'peixes', rotulo: 'Peixes e frutos do mar' },
  { codigo: 'ovos', rotulo: 'Ovos' },
  { codigo: 'laticinios', rotulo: 'Leite e derivados' },
  { codigo: 'frutas', rotulo: 'Frutas' },
  { codigo: 'vegetais', rotulo: 'Verduras e legumes' },
  { codigo: 'oleaginosas', rotulo: 'Castanhas e sementes' },
  { codigo: 'oleos', rotulo: 'Óleos e gorduras' },
  { codigo: 'doces', rotulo: 'Doces e açúcares' },
  { codigo: 'bebidas', rotulo: 'Bebidas' },
  { codigo: 'preparacoes', rotulo: 'Pratos e lanches' },
  { codigo: 'industrializados', rotulo: 'Industrializados' },
  { codigo: 'outros', rotulo: 'Outros' },
];

/** Selo exibido na busca e citação da fonte. */
export function seloOrigem(origem: string, completo = false): string {
  if (origem === 'taco') return completo ? 'TACO 4ª ed. (NEPA/UNICAMP)' : 'TACO';
  if (origem === 'base') return completo ? 'Referência (aproximado)' : 'Referência';
  return 'Comunidade';
}

export const CATALOGO_NOME_MIN = 2;
export const CATALOGO_NOME_MAX = 80;
export const KCAL_100_MAX = 900;
export const PORCAO_NOME_MAX = 40;
export const QUANTIDADE_MAX_G = 5000;

/**
 * Mesma normalização do banco (dieta_normalizar_nome): sem acento, minúsculas,
 * espaços simples. Usada na busca e na checagem de nome duplicado.
 */
export function normalizarNomeAlimento(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Escapa os curingas do LIKE (% e _) digitados pelo usuário. */
export function escaparLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export interface ValoresCalculados {
  calorias: number;
  proteinas: number | null;
  carboidratos: number | null;
  gorduras: number | null;
}

const umaCasa = (n: number) => Math.round(n * 10) / 10;

/** Valores para uma quantidade (g/ml): calorias inteiras, macros com 1 casa. */
export function calcularPorQuantidade(item: CatalogoAlimento, quantidade: number): ValoresCalculados {
  const f = Math.max(0, quantidade) / 100;
  const macro = (v: number | null) => (v === null || v === undefined ? null : umaCasa(Number(v) * f));
  return {
    calorias: Math.round(Number(item.kcal_100) * f),
    proteinas: macro(item.proteinas_100),
    carboidratos: macro(item.carboidratos_100),
    gorduras: macro(item.gorduras_100),
  };
}

/** Texto da quantidade gravado no registro: "150 g", "2 × 1 unidade (100 g)". */
export function descreverQuantidade(item: CatalogoAlimento, quantidade: number, porcoes: number | null): string {
  const qtd = `${formatarNumero(quantidade)} ${item.unidade}`;
  if (porcoes && item.porcao_nome) {
    const vezes = porcoes === 1 ? '' : `${formatarNumero(porcoes)} × `;
    return `${vezes}${item.porcao_nome} (${qtd})`.slice(0, 40);
  }
  return qtd;
}

export function formatarNumero(n: number): string {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n);
}

/** Lê um número decimal digitado ("150", "12,5"). Vazio/inválido → null. */
export function lerDecimal(texto: string | null | undefined, casas = 1): number | null {
  // Aceita vírgula ou ponto como separador decimal ("12,5" ou "12.5").
  const t = (texto ?? '').trim().replace(',', '.');
  const re = casas > 0 ? new RegExp(`^\\d{1,4}(\\.\\d{1,${casas}})?$`) : /^\d{1,4}$/;
  if (!re.test(t)) return null;
  return Number(t);
}

/** Retorna a mensagem de erro (pt-BR) ou null se o item do catálogo for válido. */
export function validarCatalogoEntrada(e: CatalogoEntrada): string | null {
  const nome = (e.nome ?? '').trim();
  if (nome.length < CATALOGO_NOME_MIN) return 'Informe o nome do alimento.';
  if (nome.length > CATALOGO_NOME_MAX) return `O nome deve ter no máximo ${CATALOGO_NOME_MAX} caracteres.`;
  if (!CATEGORIAS_CATALOGO.some((c) => c.codigo === e.categoria)) return 'Escolha a categoria.';
  if (e.unidade !== 'g' && e.unidade !== 'ml') return 'Escolha a unidade (g ou ml).';
  if (!Number.isFinite(e.kcal100) || e.kcal100 < 0 || e.kcal100 > KCAL_100_MAX) {
    return `Informe as calorias por 100 ${e.unidade} (de 0 a ${KCAL_100_MAX}).`;
  }
  const macros = [e.proteinas100, e.carboidratos100, e.gorduras100];
  for (const m of macros) {
    if (m !== null && (!Number.isFinite(m) || m < 0 || m > 100)) {
      return `Macronutrientes por 100 ${e.unidade}: de 0 a 100 g.`;
    }
  }
  if (macros.reduce<number>((s, m) => s + (m ?? 0), 0) > 100.5) {
    return `A soma de proteínas, carboidratos e gorduras não pode passar de 100 g em 100 ${e.unidade}.`;
  }
  const temNome = !!(e.porcaoNome ?? '').trim();
  const temQtd = e.porcaoQuantidade !== null;
  if (temNome !== temQtd) return 'Para a porção, informe o nome e a quantidade (ou deixe os dois vazios).';
  if ((e.porcaoNome ?? '').trim().length > PORCAO_NOME_MAX) {
    return `O nome da porção deve ter no máximo ${PORCAO_NOME_MAX} caracteres.`;
  }
  if (temQtd && (!Number.isFinite(e.porcaoQuantidade!) || e.porcaoQuantidade! <= 0 || e.porcaoQuantidade! > 2000)) {
    return `A porção deve ter entre 0,1 e 2000 ${e.unidade}.`;
  }
  return null;
}

/**
 * Ordena resultados da busca: começa com o termo > contém o termo; base antes de
 * comunidade; depois nome. Exportado para testes.
 */
export function ordenarResultados(itens: CatalogoAlimento[], termo: string): CatalogoAlimento[] {
  const t = normalizarNomeAlimento(termo);
  const peso = (c: CatalogoAlimento) => {
    const n = normalizarNomeAlimento(c.nome);
    return (n.startsWith(t) ? 0 : n.split(' ').some((p) => p.startsWith(t)) ? 1 : 2) * 2 + (c.origem === 'comunidade' ? 1 : 0);
  };
  return [...itens].sort((a, b) => peso(a) - peso(b) || a.nome.localeCompare(b.nome, 'pt-BR'));
}
