import {
  combinaBusca,
  errosCliente,
  errosProduto,
  faixaPreco,
  gastosPorFornecedor,
  historicoCliente,
  iniciais,
  linkInstagram,
  linkWhatsApp,
  mascaraCep,
  mascaraCpfCnpj,
  mascaraTelefone,
  normalizarInstagram,
} from './negocios-cadastros';

describe('negocios-cadastros', () => {
  describe('máscaras', () => {
    it('telefone celular, fixo, parcial e com 55 colado', () => {
      expect(mascaraTelefone('11987654321')).toBe('(11) 98765-4321');
      expect(mascaraTelefone('1140000000')).toBe('(11) 4000-0000');
      expect(mascaraTelefone('119')).toBe('(11) 9');
      expect(mascaraTelefone('5511987654321')).toBe('(11) 98765-4321');
      expect(mascaraTelefone('')).toBe('');
    });

    it('CPF e CNPJ pelo tamanho', () => {
      expect(mascaraCpfCnpj('12345678900')).toBe('123.456.789-00');
      expect(mascaraCpfCnpj('1234567')).toBe('123.456.7');
      expect(mascaraCpfCnpj('12345678000190')).toBe('12.345.678/0001-90');
    });

    it('CEP', () => {
      expect(mascaraCep('01310100')).toBe('01310-100');
      expect(mascaraCep('0131')).toBe('0131');
    });

    it('Instagram vira @usuario minúsculo, aceita link', () => {
      expect(normalizarInstagram(' @@Loja.Estrela ')).toBe('@loja.estrela');
      expect(normalizarInstagram('https://www.instagram.com/Loja/')).toBe('@loja');
      expect(normalizarInstagram('')).toBe('');
    });
  });

  describe('links e nomes', () => {
    it('WhatsApp só com DDD + número', () => {
      expect(linkWhatsApp('(11) 98765-4321')).toBe('https://wa.me/5511987654321');
      expect(linkWhatsApp('98765-4321')).toBeNull();
      expect(linkInstagram('@loja')).toBe('https://instagram.com/loja');
      expect(linkInstagram('')).toBeNull();
    });

    it('iniciais', () => {
      expect(iniciais('maria da silva souza')).toBe('MS');
      expect(iniciais('Ana')).toBe('A');
      expect(iniciais('  ')).toBe('?');
    });

    it('busca por nome sem acento ou pelos dígitos do telefone', () => {
      expect(combinaBusca('jose', ['José Ribeiro'])).toBeTrue();
      expect(combinaBusca('98765', ['Maria'], ['(11) 98765-4321'])).toBeTrue();
      expect(combinaBusca('12', ['Maria'], ['(11) 98765-4321'])).toBeFalse();
    });
  });

  describe('validação', () => {
    const vazio = { nome: 'Maria', telefone: '', cpf: '', cep: '' };

    it('cliente: só nome é obrigatório; o resto, se preenchido, precisa estar completo', () => {
      expect(errosCliente(vazio)).toEqual({});
      expect(errosCliente({ ...vazio, nome: ' ' }).nome).toBeDefined();
      expect(errosCliente({ ...vazio, telefone: '(11) 9876' }).telefone).toBeDefined();
      expect(errosCliente({ ...vazio, cpf: '123.456' }).cpf).toBeDefined();
      expect(errosCliente({ ...vazio, cpf: '12.345.678/0001-90' }).cpf).toBeUndefined();
      expect(errosCliente({ ...vazio, cep: '0131' }).cep).toBeDefined();
    });

    const base = { nome: 'Caneca', categoria: 1, comVariacoes: false, valor: 10, variacoes: [] };

    it('produto de preço único', () => {
      expect(errosProduto(base)).toEqual({});
      expect(errosProduto({ ...base, valor: 0 }).valor).toBeDefined();
      expect(errosProduto({ ...base, categoria: null }).categoria).toBeDefined();
    });

    it('produto com opções', () => {
      const comVar = { ...base, comVariacoes: true, valor: 0 };
      expect(errosProduto(comVar).variacoes).toContain('pelo menos');
      expect(errosProduto({ ...comVar, variacoes: [{ variacao: 'P', valor: 0 }] }).variacoes).toContain('preço');
      expect(errosProduto({ ...comVar, variacoes: [{ variacao: 'P', valor: 10 }, { variacao: 'G', valor: 12 }] })).toEqual({});
    });
  });

  describe('resumos', () => {
    it('faixa de preço', () => {
      expect(faixaPreco({ valor: 15 })).toEqual({ min: 15, max: 15 });
      expect(faixaPreco({ valor: 0, variacoes: [{ valor: 30 }, { valor: '20' }] })).toEqual({ min: 20, max: 30 });
    });

    it('histórico do cliente soma só o que foi pago', () => {
      const h = historicoCliente([
        { status: 'Finalizado', valor: 100, created_at: '2026-11-01T12:00:00Z' },
        { status: 'Aberto', valor: 50, created_at: '2026-12-10T12:00:00Z' },
      ]);
      expect(h.pedidos).toBe(2);
      expect(h.totalPago).toBe(100);
      expect(h.ultimo?.toISOString()).toBe('2026-12-10T12:00:00.000Z');
    });

    it('gastos por fornecedor somam só saídas, mesmo com valor em texto', () => {
      const m = gastosPorFornecedor([
        { fornecedor_id: 1, tipo: 'Saida', valor: '10.5' },
        { fornecedor_id: 1, tipo: 'Saida', valor: 20 },
        { fornecedor_id: 1, tipo: 'Entrada', valor: 99 },
        { fornecedor_id: null, tipo: 'Saida', valor: 5 },
      ]);
      expect(m.get(1)).toEqual({ total: 30.5, compras: 2 });
      expect(m.size).toBe(1);
    });
  });
});
