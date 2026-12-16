import { ABAS_CASA, GRUPOS_CASA, caminhoDaUrl, linkAtivo, linksDoMais } from './casa-nav';

const link = (path: string) => GRUPOS_CASA.flatMap((g) => g.links).find((l) => l.path === path)!;

describe('Casa — navegação', () => {
  it('tem 3 abas no celular + Mais', () => {
    expect(ABAS_CASA.map((a) => a.labelCurto)).toEqual(['Início', 'Compras', 'Relatórios']);
  });

  it('o Mais tem o que não virou aba', () => {
    expect(linksDoMais().map((l) => l.label)).toEqual(['Notas de compra', 'Membros', 'Categorias']);
  });

  it('limpa a URL', () => {
    expect(caminhoDaUrl('/contas-casa/?x=1#y')).toBe('/contas-casa');
    expect(caminhoDaUrl('')).toBe('/');
  });

  it('Início só acende na raiz do módulo', () => {
    const inicio = link('/contas-casa');
    expect(linkAtivo(inicio, '/contas-casa')).toBeTrue();
    expect(linkAtivo(inicio, '/contas-casa?mes=3')).toBeTrue();
    expect(linkAtivo(inicio, '/contas-casa/membros')).toBeFalse();
  });

  it('Compras acende na lista e ao ler nota, mas não no histórico de notas', () => {
    const compras = link('/contas-casa/compras');
    expect(linkAtivo(compras, '/contas-casa/compras')).toBeTrue();
    expect(linkAtivo(compras, '/contas-casa/compras/nota')).toBeTrue();
    expect(linkAtivo(compras, '/contas-casa/compras/notas')).toBeFalse();
    expect(linkAtivo(link('/contas-casa/compras/notas'), '/contas-casa/compras/notas')).toBeTrue();
  });

  it('não confunde prefixos parecidos', () => {
    expect(linkAtivo(link('/contas-casa/membros'), '/contas-casa/membrosx')).toBeFalse();
  });
});
