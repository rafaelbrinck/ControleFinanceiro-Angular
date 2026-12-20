/** Regras puras das telas de acesso (entrar e criar conta). */

export type ModoAcesso = 'entrar' | 'cadastro' | 'recuperar';

export interface DadosAcesso {
  nome?: string;
  email?: string;
  senha?: string;
  confirmacao?: string;
}

export interface ForcaSenha {
  /** 0 = vazia, 1 = fraca, 2 = média, 3 = forte. */
  nivel: 0 | 1 | 2 | 3;
  texto: string;
}

/** Mínimo aceito pelo Supabase Auth. */
export const SENHA_MINIMA = 6;

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function limparEmail(email: string | undefined | null): string {
  return (email ?? '').trim().toLowerCase();
}

export function emailValido(email: string | undefined | null): boolean {
  return EMAIL_VALIDO.test(limparEmail(email));
}

/** Lê o modo da URL (?modo=cadastro), para a futura página de apresentação. */
export function modoDaUrl(valor: string | null | undefined): ModoAcesso {
  if (valor === 'cadastro' || valor === 'criar') return 'cadastro';
  if (valor === 'recuperar') return 'recuperar';
  return 'entrar';
}

export function forcaSenha(senha: string | undefined | null): ForcaSenha {
  const s = senha ?? '';
  if (!s) return { nivel: 0, texto: '' };
  if (s.length < SENHA_MINIMA) return { nivel: 1, texto: `Fraca: use pelo menos ${SENHA_MINIMA} caracteres` };
  let pontos = 0;
  if (s.length >= 10) pontos++;
  if (/[a-z]/.test(s) && /[A-Z]/.test(s)) pontos++;
  if (/\d/.test(s)) pontos++;
  if (/[^A-Za-z0-9]/.test(s)) pontos++;
  if (pontos >= 3) return { nivel: 3, texto: 'Forte' };
  if (pontos >= 1) return { nivel: 2, texto: 'Média: misture letras, números e símbolos' };
  return { nivel: 1, texto: 'Fraca: misture letras, números e símbolos' };
}

/** Devolve a mensagem do primeiro problema ou null se dá para tentar entrar. */
export function validarEntrada(d: DadosAcesso): string | null {
  if (!limparEmail(d.email) || !d.senha) return 'Informe seu e-mail e sua senha.';
  if (!emailValido(d.email)) return 'Esse e-mail não parece certo. Confira e tente de novo.';
  return null;
}

/** Devolve a mensagem do primeiro problema ou null se o cadastro pode seguir. */
export function validarCadastro(d: DadosAcesso): string | null {
  const nome = (d.nome ?? '').trim();
  if (!nome || !limparEmail(d.email) || !d.senha || !d.confirmacao) return 'Preencha todos os campos.';
  if (nome.length < 2) return 'Informe seu nome.';
  if (!emailValido(d.email)) return 'Esse e-mail não parece certo. Confira e tente de novo.';
  if (d.senha.length < SENHA_MINIMA) return `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`;
  if (d.senha !== d.confirmacao) return 'As senhas não são iguais.';
  return null;
}

/** Pedido de link para nova senha: só precisa de um e-mail válido. */
export function validarPedidoSenha(email: string | undefined | null): string | null {
  if (!limparEmail(email)) return 'Informe o e-mail da sua conta.';
  if (!emailValido(email)) return 'Esse e-mail não parece certo. Confira e tente de novo.';
  return null;
}

/** Nova senha escolhida pelo link de recuperação. */
export function validarNovaSenha(senha: string | undefined | null, confirmacao: string | undefined | null): string | null {
  if (!senha || !confirmacao) return 'Preencha a nova senha nos dois campos.';
  if (senha.length < SENHA_MINIMA) return `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`;
  if (senha !== confirmacao) return 'As senhas não são iguais.';
  return null;
}

/** O link do e-mail voltou com erro (expirado ou já usado)? Lê o #hash e o ?query. */
export function linkDeRecuperacaoComErro(hash: string, busca: string): boolean {
  const texto = `${hash}&${busca}`.replace(/^[#?]/, '');
  return /(^|[&#?])(error|error_code|error_description)=/.test(texto);
}
