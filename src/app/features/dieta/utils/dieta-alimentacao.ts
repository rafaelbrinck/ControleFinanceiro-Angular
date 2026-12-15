import {
  AlimentoEntrada,
  AlimentoRegistro,
  ResumoAlimentacao,
  TipoRefeicao,
  TotaisDia,
} from '@app/shared/models/dieta';
import { chaveDiaLocal, inicioSemanaLocal } from './dieta-datas';

export interface DefRefeicao {
  codigo: TipoRefeicao;
  rotulo: string;
  icone: string;
  /** Horário sugerido ao lançar em outro dia (hora, minuto). */
  hora: [number, number];
}

/** Refeições na ordem do dia. O código é gravado em `dieta_alimentos.tipo_refeicao`. */
export const REFEICOES: readonly DefRefeicao[] = [
  { codigo: 'cafe_manha', rotulo: 'Café da manhã', icone: 'bi-cup-hot', hora: [7, 30] },
  { codigo: 'almoco', rotulo: 'Almoço', icone: 'bi-egg-fried', hora: [12, 30] },
  { codigo: 'lanche', rotulo: 'Lanche', icone: 'bi-apple', hora: [16, 0] },
  { codigo: 'jantar', rotulo: 'Jantar', icone: 'bi-moon-stars', hora: [20, 0] },
  { codigo: 'ceia', rotulo: 'Ceia', icone: 'bi-cup-straw', hora: [22, 30] },
];

export const NOME_MAX = 80;
export const QUANTIDADE_MAX = 40;
export const CALORIAS_MAX = 5000;
export const MACRO_MAX = 1000;
export const META_CALORIAS_MIN = 800;
export const META_CALORIAS_MAX = 6000;

export function defRefeicao(codigo: string | null | undefined): DefRefeicao | null {
  return REFEICOES.find((r) => r.codigo === codigo) ?? null;
}

/** Refeição mais provável para o horário (padrão do formulário). */
export function refeicaoPorHorario(d: Date): TipoRefeicao {
  const m = d.getHours() * 60 + d.getMinutes();
  if (m >= 5 * 60 && m < 10 * 60 + 30) return 'cafe_manha';
  if (m >= 10 * 60 + 30 && m < 15 * 60) return 'almoco';
  if (m >= 15 * 60 && m < 18 * 60 + 30) return 'lanche';
  if (m >= 18 * 60 + 30 && m < 22 * 60) return 'jantar';
  return 'ceia';
}

/** "yyyy-MM-dd" (local) + horário padrão da refeição → Date. */
export function dataNaRefeicao(chaveDia: string, tipo: TipoRefeicao): Date {
  const [y, mo, d] = chaveDia.split('-').map(Number) as [number, number, number];
  const [h, mi] = defRefeicao(tipo)?.hora ?? [12, 0];
  return new Date(y, mo - 1, d, h, mi);
}

/** Calorias digitadas: inteiro de até 4 dígitos ("1.200" aceito). Vazio ou inválido → null. */
export function lerCalorias(texto: string | null | undefined): number | null {
  const t = (texto ?? '').trim().replace(/\./g, '');
  if (!/^\d{1,4}$/.test(t)) return null;
  return Number(t);
}

/** Macronutriente opcional: "" → undefined (não informado), "12,5" → 12.5, inválido → null. */
export function lerMacro(texto: string | null | undefined): number | null | undefined {
  const t = (texto ?? '').trim().replace(',', '.');
  if (t === '') return undefined;
  if (!/^\d{1,4}(\.\d)?$/.test(t)) return null;
  return Number(t);
}

/** Retorna a mensagem de erro (pt-BR) ou null se o alimento for válido. */
export function validarAlimentoEntrada(e: AlimentoEntrada, agora: Date = new Date()): string | null {
  if (!defRefeicao(e.tipo)) return 'Escolha a refeição.';
  const nome = (e.nome ?? '').trim();
  if (!nome) return 'Informe o alimento.';
  if (nome.length > NOME_MAX) return `O nome deve ter no máximo ${NOME_MAX} caracteres.`;
  if ((e.quantidade ?? '').trim().length > QUANTIDADE_MAX) {
    return `A quantidade deve ter no máximo ${QUANTIDADE_MAX} caracteres.`;
  }
  if (!Number.isInteger(e.calorias) || e.calorias < 0 || e.calorias > CALORIAS_MAX) {
    return `Informe as calorias (de 0 a ${CALORIAS_MAX} kcal).`;
  }
  const macros: [string, number | null][] = [
    ['proteínas', e.proteinas],
    ['carboidratos', e.carboidratos],
    ['gorduras', e.gorduras],
  ];
  for (const [rotulo, v] of macros) {
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > MACRO_MAX)) {
      return `Valor de ${rotulo} inválido (0 a ${MACRO_MAX} g).`;
    }
  }
  const t = e.dataRegistro?.getTime();
  if (!Number.isFinite(t)) return 'Informe a data e a hora.';
  if (t > agora.getTime() + 5 * 60 * 1000) return 'A data não pode estar no futuro.';
  if (e.dataRegistro.getFullYear() < 2000) return 'Informe uma data a partir do ano 2000.';
  return null;
}

export function validarMetaCalorias(valor: number): string | null {
  if (!Number.isInteger(valor)) return 'Informe um número inteiro de calorias.';
  if (valor < META_CALORIAS_MIN || valor > META_CALORIAS_MAX) {
    return `Informe uma meta entre ${META_CALORIAS_MIN} e ${META_CALORIAS_MAX} kcal.`;
  }
  return null;
}

const dataDe = (r: AlimentoRegistro) => new Date(r.data_registro);
const kcal = (r: AlimentoRegistro) => Math.max(0, Math.trunc(Number(r.calorias) || 0));

/** Alimentos de um dia (chave local yyyy-MM-dd), em ordem de horário. */
export function alimentosDoDia(registros: AlimentoRegistro[], chaveDia: string): AlimentoRegistro[] {
  return registros
    .filter((r) => chaveDiaLocal(dataDe(r)) === chaveDia)
    .sort((a, b) => dataDe(a).getTime() - dataDe(b).getTime());
}

const umaCasa = (n: number) => Math.round(n * 10) / 10;

export function totalizar(registros: AlimentoRegistro[]): TotaisDia {
  let calorias = 0;
  let proteinas = 0;
  let carboidratos = 0;
  let gorduras = 0;
  let temMacros = false;
  const somar = (v: number | null | undefined, add: (n: number) => void) => {
    if (v === null || v === undefined) return;
    const n = Number(v);
    if (!Number.isFinite(n)) return;
    temMacros = true;
    add(n);
  };
  for (const r of registros) {
    calorias += kcal(r);
    somar(r.proteinas, (n) => (proteinas += n));
    somar(r.carboidratos, (n) => (carboidratos += n));
    somar(r.gorduras, (n) => (gorduras += n));
  }
  return {
    calorias,
    proteinas: umaCasa(proteinas),
    carboidratos: umaCasa(carboidratos),
    gorduras: umaCasa(gorduras),
    itens: registros.length,
    temMacros,
  };
}

export interface GrupoRefeicao {
  def: DefRefeicao;
  itens: AlimentoRegistro[];
  calorias: number;
}

/** Sempre as 5 refeições (mesmo vazias), na ordem do dia. Tipo desconhecido vai para "Lanche". */
export function agruparPorRefeicao(doDia: AlimentoRegistro[]): GrupoRefeicao[] {
  const grupos: GrupoRefeicao[] = REFEICOES.map((def) => ({ def, itens: [], calorias: 0 }));
  for (const r of doDia) {
    const g = grupos.find((x) => x.def.codigo === r.tipo_refeicao) ?? grupos[2]!;
    g.itens.push(r);
    g.calorias += kcal(r);
  }
  return grupos;
}

const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');

export type SugestaoAlimento = Pick<
  AlimentoRegistro,
  'nome' | 'quantidade' | 'calorias' | 'proteinas' | 'carboidratos' | 'gorduras' | 'id_catalogo' | 'gramas'
> & { vezes: number };

/**
 * Sugestões a partir do histórico do próprio usuário: um item por nome (sem acento/caixa),
 * com os valores da vez mais recente, ordenado por frequência e depois recência.
 * `registros` deve vir do mais recente para o mais antigo.
 */
export function sugerirAlimentos(registros: AlimentoRegistro[], termo: string, limite = 6): SugestaoAlimento[] {
  const busca = normalizar(termo);
  const porNome = new Map<string, SugestaoAlimento & { ordem: number }>();
  registros.forEach((r, i) => {
    const chave = normalizar(r.nome ?? '');
    if (!chave) return;
    const existente = porNome.get(chave);
    if (existente) {
      existente.vezes++;
      return;
    }
    porNome.set(chave, {
      nome: r.nome.trim(),
      quantidade: r.quantidade,
      calorias: r.calorias,
      proteinas: r.proteinas,
      carboidratos: r.carboidratos,
      gorduras: r.gorduras,
      id_catalogo: r.id_catalogo ?? null,
      gramas: r.gramas ?? null,
      vezes: 1,
      ordem: i,
    });
  });
  return [...porNome.entries()]
    .filter(([chave]) => !busca || chave.includes(busca))
    .map(([, v]) => v)
    .sort((a, b) => b.vezes - a.vezes || a.ordem - b.ordem)
    .slice(0, limite)
    .map(({ ordem: _o, ...s }) => s);
}

/** Resumo do dashboard: totais de hoje e dias com registro na semana (sem datas futuras). */
export function calcularResumoAlimentacao(
  registros: AlimentoRegistro[],
  metaCalorias: number | null,
  agora: Date = new Date(),
): ResumoAlimentacao {
  const inicio = inicioSemanaLocal(agora).getTime();
  const limite = agora.getTime();
  const dias = new Set<string>();
  for (const r of registros) {
    const d = dataDe(r);
    const t = d.getTime();
    if (t >= inicio && t <= limite) dias.add(chaveDiaLocal(d));
  }
  return {
    hoje: totalizar(alimentosDoDia(registros, chaveDiaLocal(agora))),
    metaCalorias,
    diasRegistradosSemana: dias.size,
  };
}

// ─── Repetir refeição ────────────────────────────────────────

/** Desloca uma chave de dia (yyyy-MM-dd) em N dias, no fuso local. */
export function deslocarDia(chave: string, dias: number): string {
  const [y, m, d] = chave.split('-').map(Number) as [number, number, number];
  return chaveDiaLocal(new Date(y, m - 1, d + dias));
}

export interface RefeicaoParaRepetir {
  /** Dia de origem (yyyy-MM-dd). */
  dia: string;
  itens: AlimentoRegistro[];
  calorias: number;
}

export const REPETIR_DIAS_MAX = 7;
export const REPETIR_ITENS_MAX = 20;

/**
 * Refeição do mesmo tipo mais recente nos dias anteriores a `chaveDia`
 * (até 7 dias para trás), para repetir com 1 toque. Null se não houver.
 */
export function refeicaoParaRepetir(
  registros: AlimentoRegistro[],
  chaveDia: string,
  tipo: TipoRefeicao,
): RefeicaoParaRepetir | null {
  const tipoDe = (r: AlimentoRegistro): TipoRefeicao => defRefeicao(r.tipo_refeicao)?.codigo ?? 'lanche';
  for (let i = 1; i <= REPETIR_DIAS_MAX; i++) {
    const dia = deslocarDia(chaveDia, -i);
    const itens = alimentosDoDia(registros, dia).filter((r) => tipoDe(r) === tipo);
    if (itens.length) {
      const lista = itens.slice(0, REPETIR_ITENS_MAX);
      return { dia, itens: lista, calorias: lista.reduce((s, r) => s + kcal(r), 0) };
    }
  }
  return null;
}

/**
 * Cópias dos itens para o dia escolhido, no horário típico da refeição
 * (ou agora, se esse horário ainda não chegou). Os valores são copiados como estão.
 */
export function montarCopias(
  itens: AlimentoRegistro[],
  chaveDia: string,
  tipo: TipoRefeicao,
  agora: Date = new Date(),
): AlimentoEntrada[] {
  const horario = dataNaRefeicao(chaveDia, tipo);
  const quando = horario.getTime() > agora.getTime() ? agora : horario;
  return itens.map((r) => ({
    tipo,
    nome: r.nome,
    quantidade: r.quantidade,
    calorias: kcal(r),
    proteinas: r.proteinas,
    carboidratos: r.carboidratos,
    gorduras: r.gorduras,
    dataRegistro: new Date(quando),
    idCatalogo: r.id_catalogo ?? null,
    gramas: r.gramas ?? null,
  }));
}
