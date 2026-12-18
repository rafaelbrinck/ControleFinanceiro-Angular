import {
  iniciais,
  itensDoPerfil,
  limparNome,
  percentualCompleto,
  tamanhoReduzido,
  textoMembroDesde,
  urlComVersao,
  validarImagem,
  validarNome,
} from './perfil-utils';

describe('perfil-utils', () => {
  it('iniciais', () => {
    expect(iniciais('Ana Paula Souza')).toBe('AS');
    expect(iniciais('  ana ')).toBe('A');
    expect(iniciais('')).toBe('?');
    expect(iniciais(null)).toBe('?');
  });

  it('nome limpo e validado', () => {
    expect(limparNome('  Ana   Paula ')).toBe('Ana Paula');
    expect(validarNome('Ana')).toBeNull();
    expect(validarNome(' a ')).not.toBeNull();
    expect(validarNome('x'.repeat(61))).not.toBeNull();
  });

  it('imagem: tipo e tamanho', () => {
    expect(validarImagem({ type: 'image/jpeg', size: 1000 })).toBeNull();
    expect(validarImagem({ type: 'application/pdf', size: 1000 })).not.toBeNull();
    expect(validarImagem({ type: 'image/png', size: 11 * 1024 * 1024 })).not.toBeNull();
  });

  it('reduz mantendo proporção e nunca aumenta', () => {
    expect(tamanhoReduzido(4000, 3000, 512)).toEqual({ largura: 512, altura: 384 });
    expect(tamanhoReduzido(1080, 1920, 512)).toEqual({ largura: 288, altura: 512 });
    expect(tamanhoReduzido(300, 200, 512)).toEqual({ largura: 300, altura: 200 });
  });

  it('url com versão troca a anterior', () => {
    expect(urlComVersao('https://x/a.jpg', 5)).toBe('https://x/a.jpg?v=5');
    expect(urlComVersao('https://x/a.jpg?v=1', 9)).toBe('https://x/a.jpg?v=9');
  });

  it('membro desde', () => {
    expect(textoMembroDesde('2025-12-10T12:00:00Z')).toBe('Na conta desde dezembro de 2025');
    expect(textoMembroDesde('lixo')).toBeNull();
    expect(textoMembroDesde(null)).toBeNull();
  });

  it('itens e percentual do perfil', () => {
    const itens = itensDoPerfil({ nome: 'Ana', logo: null, qrcode_pix: 'url' });
    expect(itens.map((i) => i.feito)).toEqual([true, false, true]);
    expect(percentualCompleto(itens)).toBe(67);
    expect(percentualCompleto(itensDoPerfil(null))).toBe(0);
  });
});
