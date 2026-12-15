/** Medidas corporais: definições, validação e resumos (funções puras). */

export type ChaveMedida =
  | 'cintura_cm'
  | 'quadril_cm'
  | 'peito_cm'
  | 'braco_cm'
  | 'coxa_cm'
  | 'panturrilha_cm'
  | 'pescoco_cm'
  | 'gordura_pct';

export interface DefMedida {
  chave: ChaveMedida;
  rotulo: string;
  unidade: 'cm' | '%';
  min: number;
  max: number;
  /** Como medir, em uma frase. */
  dica: string;
}

/** Ordem de exibição. Limites iguais aos do banco (17-medidas.sql). */
export const MEDIDAS: readonly DefMedida[] = [
  { chave: 'cintura_cm', rotulo: 'Cintura', unidade: 'cm', min: 40, max: 200, dica: 'Na altura do umbigo, sem encolher a barriga.' },
  { chave: 'quadril_cm', rotulo: 'Quadril', unidade: 'cm', min: 50, max: 220, dica: 'Na parte mais larga do bumbum, pés juntos.' },
  { chave: 'peito_cm', rotulo: 'Peito', unidade: 'cm', min: 50, max: 200, dica: 'Na linha dos mamilos, braços relaxados.' },
  { chave: 'braco_cm', rotulo: 'Braço', unidade: 'cm', min: 15, max: 70, dica: 'No meio do braço, relaxado. Sempre o mesmo lado.' },
  { chave: 'coxa_cm', rotulo: 'Coxa', unidade: 'cm', min: 25, max: 110, dica: 'No meio da coxa, em pé. Sempre o mesmo lado.' },
  { chave: 'panturrilha_cm', rotulo: 'Panturrilha', unidade: 'cm', min: 20, max: 70, dica: 'Na parte mais grossa, em pé.' },
  { chave: 'pescoco_cm', rotulo: 'Pescoço', unidade: 'cm', min: 20, max: 70, dica: 'Logo abaixo do pomo de adão.' },
  { chave: 'gordura_pct', rotulo: '% de gordura', unidade: '%', min: 3, max: 70, dica: 'Da balança de bioimpedância ou da avaliação física.' },
];

export const CHAVES_MEDIDAS: readonly ChaveMedida[] = MEDIDAS.map((m) => m.chave);
export const OBSERVACAO_MAX = 200;

export type ValoresMedidas = Partial<Record<ChaveMedida, number | null>>;

export interface MedidaRegistro extends ValoresMedidas {
  id: string;
  /** "yyyy-MM-dd" */
  data_medicao: string;
  observacao: string | null;
  created_at: string;
}

export interface MedidaEntrada {
  /** "yyyy-MM-dd" */
  dataMedicao: string;
  valores: ValoresMedidas;
  observacao: string;
}

export function defMedida(chave: ChaveMedida): DefMedida {
  return MEDIDAS.find((m) => m.chave === chave)!;
}

/** "yyyy-MM-dd" do dia local. */
export function hojeIso(agora: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}`;
}

/** "yyyy-MM-dd" → Date ao meio-dia local (evita pular de dia por fuso). */
export function dataDoIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 12);
}

/** Lê "82,5" / "82.5" (até 1 casa). Vazio → null; inválido → NaN. */
export function lerMedida(texto: string | null | undefined): number | null {
  const limpo = (texto ?? '').trim().replace(',', '.');
  if (!limpo) return null;
  return /^\d{1,3}(\.\d)?$/.test(limpo) ? Number(limpo) : NaN;
}

/** 82.5 → "82,5"; 80 → "80" */
export function formatarMedida(v: number): string {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(v);
}

/** Erro por campo (para mostrar embaixo de cada um). */
export function errosDosValores(valores: ValoresMedidas): Partial<Record<ChaveMedida, string>> {
  const erros: Partial<Record<ChaveMedida, string>> = {};
  for (const m of MEDIDAS) {
    const v = valores[m.chave];
    if (v == null) continue;
    if (!Number.isFinite(v)) erros[m.chave] = 'Use um número com até 1 casa, ex.: 82,5.';
    else if (v < m.min || v > m.max) erros[m.chave] = `Entre ${m.min} e ${m.max} ${m.unidade}.`;
  }
  return erros;
}

/** Mensagem geral (pt-BR) ou null se a medição puder ser salva. */
export function validarMedidaEntrada(e: MedidaEntrada, agora: Date = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.dataMedicao) || Number.isNaN(dataDoIso(e.dataMedicao).getTime())) {
    return 'Informe a data da medição.';
  }
  if (e.dataMedicao > hojeIso(agora)) return 'A data da medição não pode estar no futuro.';
  if (e.dataMedicao < '2000-01-01') return 'Informe uma data a partir do ano 2000.';
  const preenchidas = CHAVES_MEDIDAS.filter((c) => e.valores[c] != null);
  if (!preenchidas.length) return 'Preencha pelo menos uma medida.';
  if (Object.keys(errosDosValores(e.valores)).length) return 'Confira as medidas destacadas.';
  if (e.observacao.trim().length > OBSERVACAO_MAX) return `A observação pode ter até ${OBSERVACAO_MAX} caracteres.`;
  return null;
}

/** Linha do banco → registro com números de verdade (numeric chega como texto). */
export function normalizarMedida(linha: Record<string, unknown>): MedidaRegistro {
  const r: MedidaRegistro = {
    id: String(linha['id']),
    data_medicao: String(linha['data_medicao']),
    observacao: (linha['observacao'] as string | null) ?? null,
    created_at: String(linha['created_at'] ?? ''),
  };
  for (const c of CHAVES_MEDIDAS) {
    const v = linha[c];
    r[c] = v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
  }
  return r;
}

/** Mais recente primeiro. */
export function ordenarMedidas(registros: MedidaRegistro[]): MedidaRegistro[] {
  return [...registros].sort((a, b) => b.data_medicao.localeCompare(a.data_medicao) || b.created_at.localeCompare(a.created_at));
}

export interface ResumoMedida {
  def: DefMedida;
  atual: number;
  dataAtual: string;
  /** Diferença desde a primeira medição dessa medida (null se só há uma). */
  diferenca: number | null;
  desde: string | null;
  medicoes: number;
}

/** Para cada medida já usada: valor mais recente e variação desde a primeira. */
export function resumirMedidas(registros: MedidaRegistro[]): ResumoMedida[] {
  const ordem = ordenarMedidas(registros);
  const out: ResumoMedida[] = [];
  for (const def of MEDIDAS) {
    const com = ordem.filter((r) => r[def.chave] != null);
    if (!com.length) continue;
    const atual = com[0]!;
    const primeira = com.at(-1)!;
    const diferenca = com.length > 1 ? Math.round((atual[def.chave]! - primeira[def.chave]!) * 10) / 10 : null;
    out.push({
      def,
      atual: atual[def.chave]!,
      dataAtual: atual.data_medicao,
      diferenca,
      desde: com.length > 1 ? primeira.data_medicao : null,
      medicoes: com.length,
    });
  }
  return out;
}

/** Pontos de uma medida para o gráfico, do mais antigo ao mais recente. */
export function pontosDaMedida(registros: MedidaRegistro[], chave: ChaveMedida): { x: number; y: number }[] {
  return ordenarMedidas(registros)
    .filter((r) => r[chave] != null)
    .reverse()
    .map((r) => ({ x: dataDoIso(r.data_medicao).getTime(), y: r[chave]! }));
}

/** "−2,5 cm", "+1 %", "sem mudança" */
export function textoDiferenca(d: number, unidade: 'cm' | '%'): string {
  if (d === 0) return 'sem mudança';
  const u = unidade === '%' ? ' p.p.' : ' cm';
  return `${d > 0 ? '+' : '−'}${formatarMedida(Math.abs(d))}${u}`;
}

/** Valores do formulário a partir da última medição (para sugerir no placeholder). */
export function ultimosValores(registros: MedidaRegistro[]): ValoresMedidas {
  const v: ValoresMedidas = {};
  for (const r of resumirMedidas(registros)) v[r.def.chave] = r.atual;
  return v;
}
