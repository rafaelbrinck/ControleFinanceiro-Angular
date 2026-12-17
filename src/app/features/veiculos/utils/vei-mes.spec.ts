import { dataLocal, formatarReais, mesAtual, mesDoServico, mesmoMes, rotuloMes, somarMes } from './vei-mes';

describe('Veículos — mês de referência', () => {
  it('mês atual, soma e virada de ano', () => {
    expect(mesAtual(new Date(2026, 11, 15))).toEqual({ ano: 2026, mes: 11 });
    expect(somarMes({ ano: 2026, mes: 11 }, 1)).toEqual({ ano: 2027, mes: 0 });
    expect(somarMes({ ano: 2026, mes: 0 }, -1)).toEqual({ ano: 2025, mes: 11 });
  });

  it('rótulo e comparação', () => {
    expect(rotuloMes({ ano: 2026, mes: 2 })).toBe('Março de 2026');
    expect(mesmoMes({ ano: 2026, mes: 2 }, { ano: 2026, mes: 2 })).toBeTrue();
    expect(mesmoMes({ ano: 2026, mes: 2 }, { ano: 2025, mes: 2 })).toBeFalse();
  });

  it('converte para o mês 1–12 do serviço de contas', () => {
    expect(mesDoServico({ ano: 2026, mes: 0 })).toEqual({ mes: 1, ano: 2026 });
  });

  it('lê data do banco como dia local (dia 1 não volta para o mês anterior)', () => {
    const d = dataLocal('2026-12-01')!;
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 11, 1]);
    expect(dataLocal('')).toBeNull();
    expect(dataLocal('lixo')).toBeNull();
  });

  it('formata em reais', () => {
    expect(formatarReais(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50');
  });
});
