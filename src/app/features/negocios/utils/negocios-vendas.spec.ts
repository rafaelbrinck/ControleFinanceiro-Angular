import {
  adicionarItem,
  alterarQuantidade,
  boletoVencido,
  calcularTotais,
  contarPorStatus,
  filtrarOrcamentos,
  podeCancelar,
  problemaAoFinalizar,
  proximoStatus,
  resumoVendasMes,
  totalGanchos,
  totalItens,
} from './negocios-vendas';

describe('negocios-vendas', () => {
  const hoje = new Date(2026, 11, 15, 10, 0);
  const dez = { ano: 2026, mes: 11 };

  describe('carrinho', () => {
    it('soma quantidade do mesmo item (produto + variação) e separa variações', () => {
      let c = adicionarItem([], { id: 1, nome: 'Caneca - P', valor: 10, quantidade: 1 });
      c = adicionarItem(c, { id: 1, nome: 'Caneca - G', valor: 15, quantidade: 1 });
      c = adicionarItem(c, { id: 1, nome: 'Caneca - P', valor: 10, quantidade: 1 });
      expect(c.map((i) => [i.nome, i.quantidade])).toEqual([['Caneca - P', 2], ['Caneca - G', 1]]);
      expect(totalItens(c)).toBe(3);
    });

    it('diminuir até zero remove só aquela variação', () => {
      const c = [
        { id: 1, nome: 'Caneca - P', valor: 10, quantidade: 1 },
        { id: 1, nome: 'Caneca - G', valor: 15, quantidade: 2 },
      ];
      expect(alterarQuantidade(c, 'Caneca - P', -1).map((i) => i.nome)).toEqual(['Caneca - G']);
      expect(alterarQuantidade(c, 'Caneca - G', -1)[1]!.quantidade).toBe(1);
    });

    it('não altera a lista original', () => {
      const c = [{ nome: 'A', valor: 1, quantidade: 1 }];
      adicionarItem(c, { nome: 'A', valor: 1, quantidade: 1 });
      expect(c[0]!.quantidade).toBe(1);
    });

    it('ganchos multiplicam pela quantidade', () => {
      expect(totalGanchos([{ quantidade: 3, qtd_gancho: 2 }, { quantidade: 1 }, { quantidade: 1, qtd_gancho: 1 }])).toBe(7);
    });
  });

  describe('totais', () => {
    const itens = [{ nome: 'A', valor: 50, quantidade: 2 }];

    it('desconto em reais e frete', () => {
      const t = calcularTotais(itens, 20, 'valor', 10);
      expect(t.subtotal).toBe(100);
      expect(t.total).toBe(110);
      expect(t.totalCredito).toBeCloseTo(110 / (1 - 0.1364), 6);
      expect(t.parcela).toBeCloseTo(t.totalCredito / 5, 6);
    });

    it('desconto em porcentagem limitado a 100%', () => {
      expect(calcularTotais(itens, 0, 'porcentagem', 10).desconto).toBe(10);
      expect(calcularTotais(itens, 0, 'porcentagem', 150).total).toBe(0);
    });

    it('total nunca fica negativo', () => {
      const t = calcularTotais(itens, 0, 'valor', 500);
      expect(t.total).toBe(0);
      expect(t.totalCredito).toBe(0);
    });
  });

  describe('lista', () => {
    const lista = [
      { id: 10, status: 'Finalizado', valor: 100, created_at: '2026-12-02T15:00:00Z', cliente: { nome: 'Maria Souza' }, produtos: [{ nome: 'Caneca' }] },
      { id: 11, status: 'Aberto', valor: 50, created_at: '2026-11-20T15:00:00Z', cliente: { nome: 'João' } },
      { id: 12, status: 'Aguardando Pagamento', valor: 80, dt_boleto: '2026-12-14', created_at: '2026-12-01T15:00:00Z', cliente: { nome: 'Ana' } },
      { id: 13, status: 'Cancelado', valor: 30, created_at: '2026-12-03T15:00:00Z', cliente: { nome: 'José' } },
    ];

    it('"todos" mostra só o mês; pendentes mostram de qualquer mês', () => {
      expect(filtrarOrcamentos(lista, { mes: dez, status: 'todos', busca: '' }).map((o) => o.id)).toEqual([10, 12, 13]);
      expect(filtrarOrcamentos(lista, { mes: dez, status: 'Aberto', busca: '' }).map((o) => o.id)).toEqual([11]);
    });

    it('busca por cliente sem acento, por número e por produto', () => {
      expect(filtrarOrcamentos(lista, { mes: dez, status: 'todos', busca: 'jose' }).map((o) => o.id)).toEqual([13]);
      expect(filtrarOrcamentos(lista, { mes: dez, status: 'todos', busca: '#12' }).map((o) => o.id)).toEqual([12]);
      expect(filtrarOrcamentos(lista, { mes: dez, status: 'todos', busca: 'caneca' }).map((o) => o.id)).toEqual([10]);
    });

    it('resumo e contagem do mês', () => {
      expect(resumoVendasMes(lista, dez)).toEqual({ emAberto: 0, aReceber: 80, vendido: 100 });
      const c = contarPorStatus(lista, dez);
      expect(c.todos).toBe(3);
      expect(c.Aberto).toBe(1);
      expect(c.Finalizado).toBe(1);
    });

    it('boleto vencido só antes de hoje', () => {
      expect(boletoVencido(lista[2]!, hoje)).toBeTrue();
      expect(boletoVencido({ status: 'Aguardando Pagamento', dt_boleto: '2026-12-15' }, hoje)).toBeFalse();
      expect(boletoVencido({ status: 'Aberto', dt_boleto: '2026-01-01' }, hoje)).toBeFalse();
    });
  });

  describe('finalizar', () => {
    it('pede forma de pagamento e data do boleto', () => {
      expect(problemaAoFinalizar({ status: 'Aberto' }, hoje)).toContain('forma de pagamento');
      expect(problemaAoFinalizar({ status: 'Aberto', formaPagamento: 'Boleto' }, hoje)).toContain('vencimento');
      expect(problemaAoFinalizar({ status: 'Aberto', formaPagamento: 'Boleto', dt_boleto: '2026-12-14' }, hoje)).toContain('passou');
    });

    it('aceita boleto vencendo hoje e Pix', () => {
      expect(problemaAoFinalizar({ status: 'Aberto', formaPagamento: 'Boleto', dt_boleto: '2026-12-15' }, hoje)).toBeNull();
      expect(problemaAoFinalizar({ status: 'Aberto', formaPagamento: 'Pix' }, hoje)).toBeNull();
    });

    it('aguardando pagamento pode ser quitado mesmo com boleto vencido', () => {
      expect(problemaAoFinalizar({ status: 'Aguardando Pagamento', formaPagamento: 'Boleto', dt_boleto: '2026-01-01' }, hoje)).toBeNull();
      expect(proximoStatus({ status: 'Aguardando Pagamento', formaPagamento: 'Boleto' })).toBe('Finalizado');
    });

    it('boleto novo vai para aguardando; demais formas ficam pagas', () => {
      expect(proximoStatus({ status: 'Aberto', formaPagamento: 'Boleto' })).toBe('Aguardando Pagamento');
      expect(proximoStatus({ status: 'Aberto', formaPagamento: 'Pix' })).toBe('Finalizado');
    });

    it('não finaliza nem cancela o que já terminou', () => {
      expect(problemaAoFinalizar({ status: 'Finalizado', formaPagamento: 'Pix' }, hoje)).not.toBeNull();
      expect(podeCancelar({ status: 'Cancelado' })).toBeFalse();
      expect(podeCancelar({ status: 'Aguardando Pagamento' })).toBeTrue();
    });
  });
});
