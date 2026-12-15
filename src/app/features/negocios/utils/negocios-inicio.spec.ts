import {
  dataLocal,
  gastosPorCategoria,
  intervaloDoMes,
  noMes,
  pendenciasOrcamentos,
  resumoCaixa,
  rotuloMes,
  somarMes,
  ultimasDoMes,
  vendasDoMes,
} from './negocios-inicio';

const dez = { ano: 2026, mes: 11 };

describe('Negócios — cálculos do Início', () => {
  it('navega entre meses virando o ano', () => {
    expect(somarMes(dez, 1)).toEqual({ ano: 2027, mes: 0 });
    expect(somarMes({ ano: 2026, mes: 0 }, -1)).toEqual({ ano: 2025, mes: 11 });
    expect(rotuloMes(dez)).toBe('Dezembro de 2026');
    expect(intervaloDoMes({ ano: 2028, mes: 1 })).toEqual({ inicio: '2028-02-01', fim: '2028-02-29' });
  });

  it('lê "AAAA-MM-DD" como dia local (não cai no mês anterior)', () => {
    const d = dataLocal('2026-12-01')!;
    expect(d.getDate()).toBe(1);
    expect(d.getMonth()).toBe(11);
    expect(noMes('2026-12-01', dez)).toBeTrue();
    expect(noMes('2026-11-30', dez)).toBeFalse();
    expect(noMes('2026-12-01T00:00:00+00:00', dez)).toBeTrue();
    expect(noMes('2026-12-01T00:00:00Z', dez)).toBeTrue();
    expect(dataLocal('2026-12-01 00:00:00+00')!.getDate()).toBe(1);
    expect(dataLocal('lixo')).toBeNull();
    expect(dataLocal(undefined)).toBeNull();
  });

  it('resume o caixa do mês como o Extrato', () => {
    const r = resumoCaixa(
      [
        { tipo: 'Entrada', valor: 1000, data: '2026-12-05' },
        { tipo: 'Entrada', valor: '250.50', data: '2026-12-20' },
        { tipo: 'Saida', valor: 300, data: '2026-12-10' },
        { tipo: 'Saida', valor: 999, data: '2026-11-30' },
      ],
      dez,
    );
    expect(r).toEqual({ entradas: 1250.5, saidas: 300, saldo: 950.5, quantidade: 3 });
  });

  it('agrupa gastos por categoria e junta o resto em "Outras"', () => {
    const t = ['A', 'B', 'C'].map((cat, i) => ({ tipo: 'Saida', cat, valor: (i + 1) * 100, data: '2026-12-02' }));
    t.push({ tipo: 'Saida', cat: '', valor: 50, data: '2026-12-02' });
    t.push({ tipo: 'Entrada', cat: 'A', valor: 9999, data: '2026-12-02' });
    const g = gastosPorCategoria(t, dez, 2);
    expect(g.map((x) => x.nome)).toEqual(['C', 'B', 'Outras']);
    expect(g[0]!.proporcao).toBe(100);
    expect(g[2]!.valor).toBe(150);
  });

  it('lista as últimas do mês, mais recentes primeiro', () => {
    const u = ultimasDoMes(
      [
        { id: 1, data: '2026-12-01' },
        { id: 2, data: '2026-12-15' },
        { id: 3, data: '2026-11-15' },
        { id: 4, data: '2026-12-15' },
      ],
      dez,
      3,
    );
    expect(u.map((x) => x.id)).toEqual([4, 2, 1]);
  });

  it('pendências ignoram o mês e contam boletos vencidos', () => {
    const p = pendenciasOrcamentos(
      [
        { status: 'Aberto', valor: 100 },
        { status: 'Aguardando Pagamento', valor: 200, dt_boleto: '2026-12-14' },
        { status: 'Aguardando Pagamento', valor: 50, dt_boleto: '2026-12-15' },
        { status: 'Finalizado', valor: 999 },
      ],
      new Date(2026, 11, 15, 10),
    );
    expect(p).toEqual({ emAberto: 1, aguardando: 2, vencidos: 1, aReceber: 350 });
  });

  it('vendas do mês usam orçamentos finalizados', () => {
    const v = vendasDoMes(
      [
        { status: 'Finalizado', valor: 300, updated_at: '2026-12-03T12:00:00' },
        { status: 'Finalizado', valor: 100, created_at: '2026-12-09' },
        { status: 'Finalizado', valor: 500, updated_at: '2026-11-03T12:00:00' },
        { status: 'Aberto', valor: 80, updated_at: '2026-12-03T12:00:00' },
      ],
      dez,
    );
    expect(v).toEqual({ quantidade: 2, total: 400, ticketMedio: 200 });
  });
});
