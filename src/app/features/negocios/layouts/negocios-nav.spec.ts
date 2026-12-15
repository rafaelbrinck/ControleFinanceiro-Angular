import { ABAS_NEGOCIOS, GRUPOS_NEGOCIOS, caminhoDaUrl, linkAtivo, linksDoMais } from './negocios-nav';

const porRotulo = (r: string) => GRUPOS_NEGOCIOS.flatMap((g) => g.links).find((l) => l.label === r)!;
const aba = (r: string) => ABAS_NEGOCIOS.find((a) => a.labelCurto === r)!;

describe('Negócios — navegação', () => {
  it('limpa query string, fragmento e barra final', () => {
    expect(caminhoDaUrl('/negocios/clientes?x=1#y')).toBe('/negocios/clientes');
    expect(caminhoDaUrl('/negocios/')).toBe('/negocios');
  });

  it('Início só acende na raiz do módulo', () => {
    expect(linkAtivo(porRotulo('Início'), '/negocios')).toBeTrue();
    expect(linkAtivo(porRotulo('Início'), '/negocios/clientes')).toBeFalse();
  });

  it('telas de formulário e detalhe acendem o item da lista', () => {
    expect(linkAtivo(porRotulo('Clientes'), '/negocios/clientes/12/editar')).toBeTrue();
    expect(linkAtivo(porRotulo('Clientes'), '/negocios/clientes/novo')).toBeTrue();
    expect(linkAtivo(porRotulo('Produtos'), '/negocios/produtos/novo')).toBeTrue();
    expect(linkAtivo(porRotulo('Extrato'), '/negocios/extrato/5/editar')).toBeTrue();
    expect(linkAtivo(porRotulo('Extrato'), '/negocios/extrato/nova')).toBeTrue();
    expect(linkAtivo(porRotulo('Orçamentos'), '/negocios/orcamentos/3/recibo')).toBeTrue();
  });

  it('no menu lateral, novo orçamento acende só o próprio item', () => {
    expect(linkAtivo(porRotulo('Orçamentos'), '/negocios/orcamentos/novo')).toBeFalse();
    expect(linkAtivo(porRotulo('Novo orçamento'), '/negocios/orcamentos/novo')).toBeTrue();
    expect(linkAtivo(porRotulo('Novo orçamento'), '/negocios/orcamentos')).toBeFalse();
  });

  it('no celular, a aba Orçamentos cobre o novo orçamento', () => {
    expect(ABAS_NEGOCIOS.length).toBe(4);
    expect(linkAtivo(aba('Orçamentos'), '/negocios/orcamentos/novo')).toBeTrue();
  });

  it('"Mais" traz tudo que não virou aba, sem repetir', () => {
    const mais = linksDoMais().map((l) => l.label);
    expect(mais).toEqual(['Novo orçamento', 'Produtos', 'Cartões', 'Categorias', 'Fornecedores']);
    const todos = GRUPOS_NEGOCIOS.flatMap((g) => g.links).length;
    expect(mais.length + ABAS_NEGOCIOS.length).toBe(todos);
  });
});
