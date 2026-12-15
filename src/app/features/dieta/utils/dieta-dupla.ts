/** Modo casal ("Em dupla"): tipos e regras puras (exportadas para testes). */

export interface ResumoPessoaDupla {
  apelido: string | null;
  /** false quando o par desligou o compartilhamento de progresso. */
  compartilhaProgresso: boolean;
  xpTotal: number | null;
  xpSemana: number | null;
  nivel: number | null;
  nivelNome: string | null;
  nivelIcone: string | null;
  conquistas: number | null;
  treinosSemana: number | null;
  minutosSemana: number | null;
  diasAguaSemana: number | null;
  /** Só vem se a pessoa compartilha alimentação. */
  diasAlimentacaoSemana: number | null;
  diasMetaCaloriasSemana: number | null;
  /** Só vem se a pessoa compartilha peso: variação da média semanal (kg), nunca o peso. */
  variacaoPesoSemana: number | null;
}

export type PainelDupla =
  | { status: 'sem_dupla'; eu: { apelido: string | null } }
  | { status: 'pendente'; codigo: string; expira: string; eu: { apelido: string | null } }
  | { status: 'ativa'; desde: string | null; eu: ResumoPessoaDupla; par: ResumoPessoaDupla };

export interface PreferenciasDupla {
  apelido: string | null;
  compartilharProgresso: boolean;
  compartilharPeso: boolean;
  compartilharAlimentacao: boolean;
}

export const PREFERENCIAS_PADRAO: PreferenciasDupla = {
  apelido: null,
  compartilharProgresso: true,
  compartilharPeso: false,
  compartilharAlimentacao: false,
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

export function lerResumoPessoa(bruto: unknown): ResumoPessoaDupla {
  const o = (bruto ?? {}) as Record<string, unknown>;
  return {
    apelido: texto(o['apelido']),
    compartilhaProgresso: o['compartilha_progresso'] !== false,
    xpTotal: num(o['xp_total']),
    xpSemana: num(o['xp_semana']),
    nivel: num(o['nivel']),
    nivelNome: texto(o['nivel_nome']),
    nivelIcone: texto(o['nivel_icone']),
    conquistas: num(o['conquistas']),
    treinosSemana: num(o['treinos_semana']),
    minutosSemana: num(o['minutos_semana']),
    diasAguaSemana: num(o['dias_agua_semana']),
    diasAlimentacaoSemana: num(o['dias_alimentacao_semana']),
    diasMetaCaloriasSemana: num(o['dias_meta_calorias_semana']),
    variacaoPesoSemana: num(o['variacao_peso_semana']),
  };
}

/** Converte a resposta de dieta_dupla_painel() (JSON) em um tipo seguro. */
export function lerPainelDupla(bruto: unknown): PainelDupla {
  const o = (bruto ?? {}) as Record<string, unknown>;
  const eu = { apelido: texto((o['eu'] as Record<string, unknown> | undefined)?.['apelido']) };
  if (o['status'] === 'pendente' && texto(o['codigo'])) {
    return { status: 'pendente', codigo: texto(o['codigo'])!, expira: String(o['expira'] ?? ''), eu };
  }
  if (o['status'] === 'ativa') {
    return {
      status: 'ativa',
      desde: texto(o['desde']),
      eu: lerResumoPessoa(o['eu']),
      par: lerResumoPessoa(o['par']),
    };
  }
  return { status: 'sem_dupla', eu };
}

/** Código digitado → só letras/números maiúsculos (aceita espaços e hífen). */
export function normalizarCodigo(codigo: string): string {
  return (codigo ?? '').replace(/[^0-9a-z]/gi, '').toUpperCase();
}

export function validarCodigo(codigo: string): string | null {
  return /^[0-9A-F]{8}$/.test(normalizarCodigo(codigo)) ? null : 'O código tem 8 letras e números. Confira e tente de novo.';
}

export function validarApelido(apelido: string): string | null {
  const t = (apelido ?? '').trim();
  if (!t) return null;
  return t.length > 30 ? 'Use até 30 caracteres no apelido.' : null;
}

/** Traduz os erros das funções do banco para mensagens em pt-BR. */
export function mensagemErroDupla(mensagem: string | null | undefined): string {
  const m = mensagem ?? '';
  if (/JA_EM_DUPLA/.test(m)) return 'Você já está em uma dupla. Encerre a atual para formar outra.';
  if (/CODIGO_INVALIDO/.test(m)) return 'Código inválido ou expirado. Peça um código novo.';
  if (/CODIGO_PROPRIO/.test(m)) return 'Esse é o seu próprio código. Envie para a outra pessoa digitar.';
  if (/SEM_SESSAO/.test(m)) return 'Sua sessão expirou. Entre novamente.';
  if (/dieta_dupla|does not exist|schema cache|42883|42P01/i.test(m)) {
    return 'O modo casal ainda não foi ativado no banco. Rode o arquivo database/dieta/13-dupla.sql no Supabase.';
  }
  return 'Não foi possível concluir. Tente novamente.';
}

export type Lado = 'eu' | 'par' | 'empate' | null;

/** Quem está na frente em um número (maior vence). Null se algum lado não tiver o dado. */
export function quemLidera(eu: number | null, par: number | null): Lado {
  if (eu === null || par === null) return null;
  if (eu === par) return 'empate';
  return eu > par ? 'eu' : 'par';
}

/** Meta conjunta da semana: cada um treinar 3x. Progresso 0–100 somando os dois (máx. 3 cada). */
export const TREINOS_META_DUPLA = 3;
export function progressoDesafioTreinos(eu: number | null, par: number | null): number {
  const a = Math.min(TREINOS_META_DUPLA, Math.max(0, eu ?? 0));
  const b = Math.min(TREINOS_META_DUPLA, Math.max(0, par ?? 0));
  return Math.round(((a + b) / (TREINOS_META_DUPLA * 2)) * 100);
}
