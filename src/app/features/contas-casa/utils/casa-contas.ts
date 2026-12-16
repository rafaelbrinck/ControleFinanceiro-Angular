import { ContaCreate } from '@app/shared/models/conta';
import { MesRef } from './casa-mes';

/** O mínimo de uma conta que as regras abaixo usam. */
export interface ContaBase {
  id: number;
  valor: number;
  data_vencimento: string;
  pago: boolean;
  descricao: string;
}

export type SituacaoConta = 'paga' | 'vencida' | 'hoje' | 'a_vencer';

/** "AAAA-MM-DD" de hoje no fuso do aparelho. */
export function hojeIso(agora = new Date()): string {
  return isoDe(agora.getFullYear(), agora.getMonth() + 1, agora.getDate());
}

function isoDe(ano: number, mes1a12: number, dia: number): string {
  return `${ano}-${String(mes1a12).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Comparação em texto "AAAA-MM-DD": não sofre com fuso horário. */
export function situacaoConta(c: Pick<ContaBase, 'pago' | 'data_vencimento'>, hoje: string): SituacaoConta {
  if (c.pago) return 'paga';
  const v = String(c.data_vencimento || '').slice(0, 10);
  if (v.length < 10) return 'a_vencer';
  if (v < hoje) return 'vencida';
  return v === hoje ? 'hoje' : 'a_vencer';
}

/** Dias entre duas datas "AAAA-MM-DD" (b − a). */
export function diasEntre(a: string, b: string): number {
  const [ya, ma, da] = a.slice(0, 10).split('-').map(Number);
  const [yb, mb, db] = b.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

/** "dd/mm" sem passar por Date (evita o dia "voltar" por fuso). */
export function diaMes(iso: string): string {
  const v = String(iso || '').slice(0, 10);
  return v.length < 10 ? '—' : `${v.slice(8, 10)}/${v.slice(5, 7)}`;
}

/** Texto curto do vencimento: "vence hoje", "vence amanhã", "venceu há 3 dias"… */
export function rotuloVencimento(c: Pick<ContaBase, 'pago' | 'data_vencimento'>, hoje: string): string {
  const s = situacaoConta(c, hoje);
  const dias = diasEntre(hoje, c.data_vencimento);
  if (s === 'paga') return `venceu ${diaMes(c.data_vencimento)}`;
  if (s === 'hoje') return 'vence hoje';
  if (s === 'vencida') return dias === -1 ? 'venceu ontem' : `venceu há ${-dias} dias`;
  if (dias === 1) return 'vence amanhã';
  return `vence ${diaMes(c.data_vencimento)}`;
}

export interface GruposContas<T> {
  vencidas: T[];
  aVencer: T[];
  pagas: T[];
}

/** Vencidas (mais antiga primeiro) → a vencer (mais próxima primeiro, incluindo hoje) → pagas. */
export function agruparContas<T extends ContaBase>(contas: readonly T[], hoje: string): GruposContas<T> {
  const porData = (a: T, b: T) => a.data_vencimento.localeCompare(b.data_vencimento) || a.descricao.localeCompare(b.descricao, 'pt-BR');
  const g: GruposContas<T> = { vencidas: [], aVencer: [], pagas: [] };
  for (const c of contas) {
    const s = situacaoConta(c, hoje);
    if (s === 'paga') g.pagas.push(c);
    else if (s === 'vencida') g.vencidas.push(c);
    else g.aVencer.push(c);
  }
  g.vencidas.sort(porData);
  g.aVencer.sort(porData);
  g.pagas.sort(porData);
  return g;
}

export interface ResumoMesCasa {
  total: number;
  pago: number;
  falta: number;
  vencido: number;
  qtdVencidas: number;
  qtdContas: number;
  qtdPagas: number;
  /** Parte de cada um (total ÷ membros); null sem membros. */
  porPessoa: number | null;
  /** 0–100 do total já pago. */
  pctPago: number;
}

const centavos = (n: number) => Math.round(n * 100) / 100;

export function resumoMes(contas: readonly ContaBase[], qtdMembros: number, hoje: string): ResumoMesCasa {
  let total = 0;
  let pago = 0;
  let vencido = 0;
  let qtdVencidas = 0;
  let qtdPagas = 0;
  for (const c of contas) {
    const v = Number(c.valor) || 0;
    total += v;
    const s = situacaoConta(c, hoje);
    if (s === 'paga') {
      pago += v;
      qtdPagas++;
    } else if (s === 'vencida') {
      vencido += v;
      qtdVencidas++;
    }
  }
  return {
    total: centavos(total),
    pago: centavos(pago),
    falta: centavos(total - pago),
    vencido: centavos(vencido),
    qtdVencidas,
    qtdContas: contas.length,
    qtdPagas,
    porPessoa: qtdMembros > 0 ? centavos(total / qtdMembros) : null,
    pctPago: total > 0 ? Math.round((pago / total) * 100) : 0,
  };
}

// ─── Formulário de conta ────────────────────────────────────────────────────

export type TipoConta = 'unica' | 'fixa' | 'parcelada';
export const PARCELAS_MIN = 2;
export const PARCELAS_MAX = 60;
export const DESCRICAO_MAX = 80;

/** Máscara de dinheiro: só dígitos, os dois últimos são centavos. "12345" → 123.45 */
export function valorDosDigitos(texto: string): number {
  const d = String(texto ?? '').replace(/\D/g, '').slice(0, 11);
  return d ? Number(d) / 100 : 0;
}

export function formatarValorCampo(valor: number): string {
  return valor > 0 ? valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
}

/** Soma meses mantendo o dia (31/jan + 1 → 28 ou 29/fev). */
export function adicionarMeses(iso: string, meses: number): string {
  const [ano, mes, dia] = String(iso).slice(0, 10).split('-').map(Number);
  if (!ano || !mes || !dia) return iso;
  const idx = mes - 1 + meses;
  const anoD = ano + Math.floor(idx / 12);
  const mesD = ((idx % 12) + 12) % 12;
  const ultimo = new Date(anoD, mesD + 1, 0).getDate();
  return isoDe(anoD, mesD + 1, Math.min(dia, ultimo));
}

/** Vencimento sugerido: hoje se o mês exibido é o atual; senão dia 1 do mês exibido. */
export function vencimentoPadrao(ref: MesRef, agora = new Date()): string {
  const mesmo = ref.ano === agora.getFullYear() && ref.mes === agora.getMonth();
  const ultimo = new Date(ref.ano, ref.mes + 1, 0).getDate();
  return isoDe(ref.ano, ref.mes + 1, Math.min(mesmo ? agora.getDate() : 1, ultimo));
}

export interface ContaFormulario {
  descricao: string;
  valor: number;
  vencimento: string;
  idCategoria: number | null;
  tipo: TipoConta;
  parcelas: number;
  pago: boolean;
  pagoPor: number | null;
}

/** Primeiro problema do formulário, ou null. `editando` ignora o parcelamento. */
export function validarConta(f: ContaFormulario, editando: boolean): string | null {
  if (!(f.valor > 0)) return f.tipo === 'parcelada' && !editando ? 'Informe o valor de cada parcela.' : 'Informe o valor da conta.';
  if (f.valor >= 10_000_000) return 'Valor alto demais.';
  if (!f.descricao.trim()) return 'Dê um nome para a conta (ex.: Luz, Internet).';
  if (f.descricao.trim().length > DESCRICAO_MAX) return `O nome pode ter até ${DESCRICAO_MAX} letras.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.vencimento)) return 'Escolha a data de vencimento.';
  if (!f.idCategoria) return 'Escolha uma categoria.';
  if (!editando && f.tipo === 'parcelada') {
    const n = Math.floor(f.parcelas);
    if (!(n >= PARCELAS_MIN && n <= PARCELAS_MAX)) return `Parcelas: de ${PARCELAS_MIN} a ${PARCELAS_MAX}.`;
  }
  if (f.pago && !f.pagoPor) return 'Diga quem pagou.';
  return null;
}

/**
 * Linhas a gravar. Parcelada: N contas "Nome (i/N)" com vencimento mês a mês,
 * mesmo grupo; só a 1ª pode já nascer paga. `novoGrupo` gera o id do grupo.
 */
export function montarContas(
  f: ContaFormulario,
  base: { idFamilia: number; idCriador: number },
  novoGrupo: () => string,
): ContaCreate[] {
  const comum = {
    id_familia: base.idFamilia,
    id_criador: base.idCriador,
    valor: centavos(f.valor),
    id_categoria: Number(f.idCategoria),
  };
  const nome = f.descricao.trim();
  if (f.tipo !== 'parcelada') {
    return [{
      ...comum,
      descricao: nome,
      data_vencimento: f.vencimento,
      is_fixa: f.tipo === 'fixa',
      pago: f.pago,
      pago_por: f.pago ? f.pagoPor : null,
      id_grupo_parcelamento: null,
    }];
  }
  const n = Math.floor(f.parcelas);
  const grupo = novoGrupo();
  return Array.from({ length: n }, (_, i) => ({
    ...comum,
    descricao: `${nome} (${i + 1}/${n})`,
    data_vencimento: adicionarMeses(f.vencimento, i),
    is_fixa: false,
    pago: i === 0 && f.pago,
    pago_por: i === 0 && f.pago ? f.pagoPor : null,
    id_grupo_parcelamento: grupo,
  }));
}

/** "Fulano" a partir do membro (nome, usuário ou genérico). */
export function nomeDoMembro(m: { usuario?: { nome?: string | null; username?: string | null } | null } | null | undefined): string {
  return m?.usuario?.nome?.trim() || m?.usuario?.username?.trim() || 'Sem nome';
}
