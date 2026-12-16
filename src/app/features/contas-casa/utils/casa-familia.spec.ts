import { iniciais, limparUsuario, ordenarMembros, papelDoMembro, sugestoesFaltando, validarCategoria } from './casa-familia';

describe('Casa — família', () => {
  const cats = [
    { id: 1, nome: 'Moradia' },
    { id: 2, nome: 'Saúde' },
  ];

  it('valida nome de categoria', () => {
    expect(validarCategoria('  ', cats)).toBe('Dê um nome para a categoria.');
    expect(validarCategoria('x'.repeat(41), cats)).toContain('40');
    expect(validarCategoria('Lazer', cats)).toBeNull();
  });

  it('não deixa repetir nome (sem ligar para acento, maiúscula ou espaço)', () => {
    expect(validarCategoria(' moradia ', cats)).toContain('Já existe');
    expect(validarCategoria('SAUDE', cats)).toContain('Já existe');
    expect(validarCategoria('Saúde', cats, 2)).toBeNull();
  });

  it('sugestões somem quando a família já tem', () => {
    const s = sugestoesFaltando([{ nome: 'moradia' }, { nome: 'Mercado' }]).map((x) => x.nome);
    expect(s).not.toContain('Moradia');
    expect(s).not.toContain('Mercado');
    expect(s).toContain('Saúde');
  });

  it('papel do membro', () => {
    expect(papelDoMembro({ id_membro: 'a', role: 'admin' }, 'a')).toBe('titular');
    expect(papelDoMembro({ id_membro: 'b', role: 'admin' }, 'a')).toBe('admin');
    expect(papelDoMembro({ id_membro: 'c', role: 'membro' }, 'a')).toBe('membro');
  });

  it('ordena: titular, você, depois por nome', () => {
    const ms = [
      { id_membro: 'z', n: 'Bia' },
      { id_membro: 'eu', n: 'Zeca' },
      { id_membro: 'adm', n: 'Rafa' },
      { id_membro: 'y', n: 'Ana' },
    ];
    expect(ordenarMembros(ms, 'adm', 'eu', (m) => m.n).map((m) => m.n)).toEqual(['Rafa', 'Zeca', 'Ana', 'Bia']);
  });

  it('limpa o usuário digitado e faz iniciais', () => {
    expect(limparUsuario(' @@ana.silva ')).toBe('ana.silva');
    expect(iniciais('Ana Maria Silva')).toBe('AS');
    expect(iniciais('rafael')).toBe('R');
    expect(iniciais('  ')).toBe('?');
  });
});
