import { ABAS_VEICULOS, GRUPOS_VEICULOS, caminhoDaUrl, linkAtivo } from './vei-nav';

describe('Veículos — navegação', () => {
  const [inicio, historico, relatorios, meus] = ABAS_VEICULOS;

  it('tem as quatro abas na ordem do celular', () => {
    expect(ABAS_VEICULOS.map((a) => a.labelCurto)).toEqual(['Início', 'Histórico', 'Relatórios', 'Veículos']);
  });

  it('o menu lateral tem todos os itens das abas', () => {
    const lateral = GRUPOS_VEICULOS.flatMap((g) => g.links.map((l) => l.path));
    expect(lateral).toEqual(ABAS_VEICULOS.map((a) => a.path));
  });

  it('Início só acende na raiz', () => {
    expect(linkAtivo(inicio, '/veiculos')).toBeTrue();
    expect(linkAtivo(inicio, '/veiculos/?x=1')).toBeTrue();
    expect(linkAtivo(inicio, '/veiculos/historico')).toBeFalse();
  });

  it('Histórico acende também nos endereços antigos', () => {
    expect(linkAtivo(historico, '/veiculos/historico')).toBeTrue();
    expect(linkAtivo(historico, '/veiculos/abastecimentos')).toBeTrue();
    expect(linkAtivo(historico, '/veiculos/manutencoes')).toBeTrue();
    expect(linkAtivo(historico, '/veiculos/relatorios')).toBeFalse();
  });

  it('Relatórios e Veículos acendem nas próprias telas', () => {
    expect(linkAtivo(relatorios, '/veiculos/relatorios')).toBeTrue();
    expect(linkAtivo(meus, '/veiculos/meus')).toBeTrue();
    expect(linkAtivo(meus, '/veiculos')).toBeFalse();
  });

  it('limpa a URL', () => {
    expect(caminhoDaUrl('/veiculos/historico/?a=1#b')).toBe('/veiculos/historico');
    expect(caminhoDaUrl('/')).toBe('/');
  });
});
