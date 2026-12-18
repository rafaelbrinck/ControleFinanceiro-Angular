/** Regras puras da tela de perfil (sem Angular nem Supabase). */

export const NOME_MAX = 60;
export const IMAGEM_MAX_BYTES = 10 * 1024 * 1024;

/** "Rafael Vasconcellos" → "RV"; "ana" → "A"; vazio → "?". */
export function iniciais(nome: string | null | undefined): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  const primeira = partes[0][0];
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : '';
  return (primeira + ultima).toUpperCase();
}

/** Nome sem espaços sobrando ("  Ana   Paula " → "Ana Paula"). */
export function limparNome(nome: string): string {
  return nome.trim().replace(/\s+/g, ' ');
}

/** Mensagem de erro do nome, ou null se está ok. */
export function validarNome(nome: string): string | null {
  const n = limparNome(nome);
  if (n.length < 2) return 'Digite seu nome (pelo menos 2 letras).';
  if (n.length > NOME_MAX) return `O nome pode ter no máximo ${NOME_MAX} letras.`;
  return null;
}

/** Mensagem de erro da imagem escolhida, ou null se pode usar. */
export function validarImagem(arquivo: { type: string; size: number }): string | null {
  if (!arquivo.type.startsWith('image/')) return 'Escolha um arquivo de imagem (foto ou print).';
  if (arquivo.size > IMAGEM_MAX_BYTES) return 'A imagem é muito grande (máximo 10 MB).';
  return null;
}

/** Tamanho reduzido mantendo a proporção; nunca aumenta a imagem. */
export function tamanhoReduzido(largura: number, altura: number, maximo: number): { largura: number; altura: number } {
  const maior = Math.max(largura, altura);
  if (maior <= maximo) return { largura, altura };
  const fator = maximo / maior;
  return { largura: Math.round(largura * fator), altura: Math.round(altura * fator) };
}

/** URL pública com marcador de versão, para o navegador não mostrar a foto antiga. */
export function urlComVersao(url: string, agora = Date.now()): string {
  const base = url.split('?')[0];
  return `${base}?v=${agora}`;
}

/** "Na conta desde dezembro de 2025". Null se a data não for válida. */
export function textoMembroDesde(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const mes = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(d);
  return `Na conta desde ${mes}`;
}

export interface ItemPerfil {
  chave: 'foto' | 'nome' | 'pix';
  rotulo: string;
  feito: boolean;
}

/** O que falta para o perfil ficar completo (foto, nome e Pix). */
export function itensDoPerfil(u: { nome?: string | null; logo?: string | null; qrcode_pix?: string | null } | null | undefined): ItemPerfil[] {
  return [
    { chave: 'nome', rotulo: 'Seu nome', feito: !!u?.nome?.trim() },
    { chave: 'foto', rotulo: 'Foto de perfil', feito: !!u?.logo },
    { chave: 'pix', rotulo: 'QR Code do Pix', feito: !!u?.qrcode_pix },
  ];
}

export function percentualCompleto(itens: readonly ItemPerfil[]): number {
  if (!itens.length) return 100;
  return Math.round((itens.filter((i) => i.feito).length / itens.length) * 100);
}
