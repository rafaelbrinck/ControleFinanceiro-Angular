import {
  SENHA_MINIMA,
  emailValido,
  forcaSenha,
  limparEmail,
  linkDeRecuperacaoComErro,
  modoDaUrl,
  validarCadastro,
  validarEntrada,
  validarNovaSenha,
  validarPedidoSenha,
} from './acesso-utils';

describe('acesso-utils', () => {
  it('limpa e valida e-mail', () => {
    expect(limparEmail('  Ana@Mail.COM ')).toBe('ana@mail.com');
    expect(emailValido(' ana@mail.com ')).toBeTrue();
    expect(emailValido('ana@mail')).toBeFalse();
    expect(emailValido('')).toBeFalse();
    expect(emailValido(undefined)).toBeFalse();
  });

  it('lê o modo da URL', () => {
    expect(modoDaUrl('cadastro')).toBe('cadastro');
    expect(modoDaUrl('criar')).toBe('cadastro');
    expect(modoDaUrl('entrar')).toBe('entrar');
    expect(modoDaUrl('recuperar')).toBe('recuperar');
    expect(modoDaUrl(null)).toBe('entrar');
    expect(modoDaUrl('qualquer')).toBe('entrar');
  });

  it('mede a força da senha', () => {
    expect(forcaSenha('').nivel).toBe(0);
    expect(forcaSenha('abc').nivel).toBe(1);
    expect(forcaSenha('abcdef').nivel).toBe(1);
    expect(forcaSenha('abcdef1').nivel).toBe(2);
    expect(forcaSenha('Abcdef12!').nivel).toBe(3);
  });

  it('valida a entrada', () => {
    expect(validarEntrada({})).toContain('e-mail e sua senha');
    expect(validarEntrada({ email: 'a@b.com' })).toContain('e-mail e sua senha');
    expect(validarEntrada({ email: 'ab', senha: 'x' })).toContain('não parece certo');
    expect(validarEntrada({ email: 'a@b.com', senha: 'x' })).toBeNull();
  });

  it('valida o cadastro', () => {
    const ok = { nome: 'Ana', email: 'ana@mail.com', senha: 'segredo1', confirmacao: 'segredo1' };
    expect(validarCadastro(ok)).toBeNull();
    expect(validarCadastro({ ...ok, nome: '  ' })).toContain('Preencha');
    expect(validarCadastro({ ...ok, nome: 'A' })).toContain('nome');
    expect(validarCadastro({ ...ok, email: 'ana' })).toContain('não parece certo');
    const curta = 'a'.repeat(SENHA_MINIMA - 1);
    expect(validarCadastro({ ...ok, senha: curta, confirmacao: curta })).toContain('pelo menos');
    expect(validarCadastro({ ...ok, confirmacao: 'outra123' })).toContain('não são iguais');
  });

  it('valida o pedido de nova senha', () => {
    expect(validarPedidoSenha('')).toContain('Informe');
    expect(validarPedidoSenha('ana')).toContain('não parece certo');
    expect(validarPedidoSenha(' ana@mail.com ')).toBeNull();
  });

  it('valida a nova senha', () => {
    expect(validarNovaSenha('', '')).toContain('dois campos');
    expect(validarNovaSenha('abc', 'abc')).toContain('pelo menos');
    expect(validarNovaSenha('segredo1', 'segredo2')).toContain('não são iguais');
    expect(validarNovaSenha('segredo1', 'segredo1')).toBeNull();
  });

  it('percebe link de recuperação com erro', () => {
    expect(linkDeRecuperacaoComErro('#error=access_denied&error_code=otp_expired', '')).toBeTrue();
    expect(linkDeRecuperacaoComErro('', '?error_description=Email+link+is+invalid')).toBeTrue();
    expect(linkDeRecuperacaoComErro('#access_token=abc&type=recovery', '')).toBeFalse();
    expect(linkDeRecuperacaoComErro('', '')).toBeFalse();
  });
});
