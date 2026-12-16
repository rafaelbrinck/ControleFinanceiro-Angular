import {
  ContaRelatorio,
  acertoDeContas,
  contasDoMes,
  evolucaoMensal,
  gastosPorCategoria,
  quemPagaQuem,
  ultimosMeses,
  variacao,
} from './casa-relatorio';

const paga = (valor: number, pagoPor: number | null, data = '2026-12-10'): ContaRelatorio => ({ valor, pago: true, pago_por: pagoPor, data_vencimento: data });
const aberta = (valor: number, data = '2026-12-20'): ContaRelatorio => ({ valor, pago: false, pago_por: null, data_vencimento: data });
const RAFA = { id: 1, nome: 'Rafael' };
const ANA = { id: 2, nome: 'Ana' };

describe('Casa — relatórios', () => {
  it('acerto entre duas pessoas: quem pagou menos paga a diferença da metade', () => {
    const a = acertoDeContas([paga(600, 1), paga(200, 2), aberta(300)], [RAFA, ANA]);
    expect(a.totalPago).toBe(800);
    expect(a.emAberto).toBe(300);
    expect(a.pessoas.map((p) => [p.nome, p.saldo])).toEqual([['Rafael', 200], ['Ana', -200]]);
    expect(a.transferencias).toEqual([{ de: 'Ana', para: 'Rafael', valor: 200 }]);
  });

  it('tudo dividido certinho não gera transferência', () => {
    const a = acertoDeContas([paga(100, 1), paga(100, 2)], [RAFA, ANA]);
    expect(a.transferencias).toEqual([]);
  });

  it('não perde centavo na divisão por três', () => {
    const tres = [RAFA, ANA, { id: 3, nome: 'Bia' }];
    const a = acertoDeContas([paga(100, 1)], tres);
    const partes = a.pessoas.map((p) => p.parte);
    expect(Math.round(partes.reduce((s, v) => s + v, 0) * 100)).toBe(10000);
    const recebido = a.transferencias.reduce((s, t) => s + t.valor, 0);
    expect(Math.round(recebido * 100)).toBe(6666);
    expect(a.transferencias.every((t) => t.para === 'Rafael')).toBeTrue();
  });

  it('quem saiu da família e pagou entra como credor', () => {
    const a = acertoDeContas([paga(100, 9)], [RAFA, ANA]);
    expect(a.transferencias).toEqual([
      { de: 'Rafael', para: 'Quem saiu da família', valor: 50 },
      { de: 'Ana', para: 'Quem saiu da família', valor: 50 },
    ]);
  });

  it('conta paga sem "quem pagou" não vira dívida de ninguém', () => {
    const a = acertoDeContas([paga(100, null), paga(100, 1)], [RAFA, ANA]);
    expect(a.totalPago).toBe(200);
    // Rafael pagou 100 de 200 → parte 100 cada; Ana devia 100, mas 100 foi pago "pela casa".
    expect(a.transferencias).toEqual([]);
  });

  it('sem membros, sem transferências', () => {
    expect(acertoDeContas([paga(100, 1)], []).transferencias).toEqual([]);
  });

  it('quem paga quem usa o menor número de Pix', () => {
    const t = quemPagaQuem([
      { nome: 'A', saldo: 3000 },
      { nome: 'B', saldo: -1000 },
      { nome: 'C', saldo: -2000 },
    ]);
    expect(t).toEqual([
      { de: 'C', para: 'A', valor: 20 },
      { de: 'B', para: 'A', valor: 10 },
    ]);
  });

  it('gastos por categoria com porcentagem', () => {
    const g = gastosPorCategoria([
      { valor: 300, pago: true, data_vencimento: '2026-12-01', id_categoria: 1, categoria: { nome: 'Moradia', cor: '#111' } },
      { valor: 100, pago: false, data_vencimento: '2026-12-02', id_categoria: 2, categoria: { nome: 'Mercado', cor: '#222' } },
      { valor: 100, pago: false, data_vencimento: '2026-12-03', id_categoria: 1, categoria: { nome: 'Moradia', cor: '#111' } },
    ]);
    expect(g.map((x) => [x.nome, x.total, x.pct])).toEqual([['Moradia', 400, 80], ['Mercado', 100, 20]]);
  });

  it('últimos 6 meses atravessando o ano', () => {
    const u = ultimosMeses({ ano: 2027, mes: 1 });
    expect(u.meses.length).toBe(6);
    expect(u.meses[0]).toEqual({ ano: 2026, mes: 8 });
    expect(u.inicio).toBe('2026-09-01');
    expect(u.fim).toBe('2027-02-28');
  });

  it('contas do mês e evolução', () => {
    const contas = [aberta(100, '2026-11-05'), aberta(50, '2026-12-05'), aberta(150, '2026-12-25')];
    expect(contasDoMes(contas, { ano: 2026, mes: 11 }).length).toBe(2);
    const ev = evolucaoMensal(contas, [{ ano: 2026, mes: 10 }, { ano: 2026, mes: 11 }]);
    expect(ev.map((e) => [e.rotulo, e.total, e.altura])).toEqual([['nov', 100, 50], ['dez', 200, 100]]);
  });

  it('variação entre meses', () => {
    expect(variacao(120, 100)).toBe(20);
    expect(variacao(80, 100)).toBe(-20);
    expect(variacao(80, 0)).toBeNull();
  });
});
