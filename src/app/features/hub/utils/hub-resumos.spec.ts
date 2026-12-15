import { formatarDuracaoCurta, resumoContas, resumoDieta, resumoJornada, resumoVeiculos, saudacaoPorHora } from './hub-resumos';

const em = (h: number, m = 0, d = 15) => new Date(2026, 11, d, h, m).toISOString();

describe('Hub — resumos dos módulos', () => {
  it('jornada: sem ponto, em andamento e encerrada', () => {
    const agora = new Date(2026, 11, 15, 12, 30);
    expect(resumoJornada([], agora)).toBe('Nenhum ponto registrado hoje');
    expect(resumoJornada([{ created_at: em(8, 0, 14), tipo: 'Entrada' }], agora)).toBe('Nenhum ponto registrado hoje');
    expect(resumoJornada([{ created_at: em(8, 15), tipo: 'Entrada' }], agora)).toBe('Em jornada desde 08:15 · 4h15 hoje');
    expect(
      resumoJornada(
        [
          { created_at: em(8), tipo: 'Entrada' },
          { created_at: em(12), tipo: 'Saida' },
          { created_at: em(13), tipo: 'Entrada' },
          { created_at: em(17, 30), tipo: 'Saida' },
        ],
        new Date(2026, 11, 15, 20),
      ),
    ).toBe('8h30 trabalhadas hoje');
    expect(formatarDuracaoCurta(25 * 60000)).toBe('25min');
  });

  it('contas, veículos e dieta', () => {
    expect(resumoContas([])).toBe('Nenhuma conta neste mês');
    expect(resumoContas([{ valor: 100, pago: true }])).toBe('Tudo pago este mês');
    expect(resumoContas([{ valor: 100, pago: false }, { valor: '50.5', pago: null }, { valor: 10, pago: true }]))
      .toMatch(/^2 contas a pagar · R\$\s?150,50$/);
    expect(resumoVeiculos([])).toBe('Nenhum veículo cadastrado');
    expect(resumoVeiculos(['Corolla'])).toBe('Corolla');
    expect(resumoVeiculos(['Corolla', 'Moto'])).toBe('2 veículos · Corolla e mais 1');
    expect(resumoDieta(3, 'Atleta', 120)).toBe('Nível 3 · Atleta · +120 XP na semana');
    expect(resumoDieta(null, null, 0)).toBe('Comece sua evolução');
  });

  it('saudação pelo horário', () => {
    expect(saudacaoPorHora(new Date(2026, 0, 1, 8))).toBe('Bom dia');
    expect(saudacaoPorHora(new Date(2026, 0, 1, 14))).toBe('Boa tarde');
    expect(saudacaoPorHora(new Date(2026, 0, 1, 21))).toBe('Boa noite');
  });
});
