/** Regras puras das telas de Família (membros e categorias). */

export const CATEGORIA_NOME_MAX = 40;

/** Paleta das categorias: boa leitura em fundo branco. */
export const CORES_CATEGORIA = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#64748b'] as const;

/** Sugestões para a família começar rápido. */
export const SUGESTOES_CATEGORIAS: readonly { nome: string; cor: string }[] = [
  { nome: 'Moradia', cor: '#6366f1' },
  { nome: 'Luz e água', cor: '#0ea5e9' },
  { nome: 'Internet e celular', cor: '#8b5cf6' },
  { nome: 'Mercado', cor: '#10b981' },
  { nome: 'Cartão', cor: '#ec4899' },
  { nome: 'Transporte', cor: '#f59e0b' },
  { nome: 'Saúde', cor: '#ef4444' },
  { nome: 'Lazer', cor: '#64748b' },
];

const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

/** null = ok; senão, a mensagem para mostrar. */
export function validarCategoria(
  nome: string,
  existentes: readonly { id: number; nome: string }[],
  idEditando: number | null = null,
): string | null {
  const limpo = nome.trim();
  if (!limpo) return 'Dê um nome para a categoria.';
  if (limpo.length > CATEGORIA_NOME_MAX) return `Use até ${CATEGORIA_NOME_MAX} letras.`;
  const chave = normalizar(limpo);
  if (existentes.some((c) => c.id !== idEditando && normalizar(c.nome) === chave)) return 'Já existe uma categoria com esse nome.';
  return null;
}

/** Sugestões que a família ainda não tem. */
export function sugestoesFaltando(existentes: readonly { nome: string }[]): { nome: string; cor: string }[] {
  const tem = new Set(existentes.map((c) => normalizar(c.nome)));
  return SUGESTOES_CATEGORIAS.filter((s) => !tem.has(normalizar(s.nome)));
}

export type PapelMembro = 'titular' | 'admin' | 'membro';

export function papelDoMembro(m: { id_membro: string; role?: string | null }, admId: string | null | undefined): PapelMembro {
  if (admId && m.id_membro === admId) return 'titular';
  return m.role === 'admin' ? 'admin' : 'membro';
}

export const ROTULO_PAPEL: Record<PapelMembro, string> = {
  titular: 'Criou a família',
  admin: 'Organiza categorias',
  membro: 'Membro',
};

/** Ordem da lista: titular, depois você, depois os outros por nome. */
export function ordenarMembros<T extends { id_membro: string }>(
  membros: readonly T[],
  admId: string | null | undefined,
  eu: string | null | undefined,
  nome: (m: T) => string,
): T[] {
  const peso = (m: T) => (m.id_membro === admId ? 0 : m.id_membro === eu ? 1 : 2);
  return [...membros].sort((a, b) => peso(a) - peso(b) || nome(a).localeCompare(nome(b), 'pt-BR'));
}

/** "rafael" a partir de "@Rafael " — o campo aceita com ou sem @. */
export function limparUsuario(texto: string): string {
  return texto.trim().replace(/^@+/, '').trim();
}

export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  const a = partes[0].charAt(0);
  const b = partes.length > 1 ? partes[partes.length - 1].charAt(0) : '';
  return (a + b).toUpperCase();
}
