import { RelatorioVeiculo } from '@app/shared/models/veiculo';
import { fatiasGasto, formatarKmL, formatarReais, linhaLancamento, mesDoServico, rotuloDia, ultimoTrecho, valorCurto } from './veiculos-inicio';
import { EventoTimeline } from '@app/shared/models/veiculo';

describe('veiculos-inicio', () => {
  it('fatias do gasto somam 100%', () => {
    expect(fatiasGasto({ abastecimentos: 300, manutencoes: 100 })).toEqual({ combustivel: 75, manutencao: 25 });
    expect(fatiasGasto({ abastecimentos: 1, manutencoes: 2 })).toEqual({ combustivel: 33, manutencao: 67 });
    expect(fatiasGasto({ abastecimentos: 0, manutencoes: 0 })).toEqual({ combustivel: 0, manutencao: 0 });
  });

  it('rótulo do dia', () => {
    expect(rotuloDia('2026-12-17', '2026-12-17')).toBe('Hoje');
    expect(rotuloDia('2026-12-16', '2026-12-17')).toBe('Ontem');
    expect(rotuloDia('2026-11-30', '2026-12-01')).toBe('Ontem');
    expect(rotuloDia('2026-12-02', '2026-12-17')).toBe('02/12');
  });

  it('formata km/L e reais', () => {
    expect(formatarKmL(27.345)).toBe('27,3 km/L');
    expect(formatarKmL(null)).toBeNull();
    expect(formatarKmL(0)).toBeNull();
    expect(formatarReais(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50');
  });

  it('último trecho pela data de fim', () => {
    const t = (ate: string, kmPorLitro: number) => ({ de: '', ate, km: 1, litros: 1, kmPorLitro, custoPorKm: 0 });
    const rel = { combustivel: { trechos: [t('2026-12-10', 30), t('2026-12-02', 20)] } } as unknown as RelatorioVeiculo;
    expect(ultimoTrecho(rel)!.kmPorLitro).toBe(30);
    expect(ultimoTrecho(null)).toBeNull();
  });

  it('mês do serviço é 1–12', () => {
    expect(mesDoServico({ ano: 2026, mes: 0 })).toEqual({ mes: 1, ano: 2026 });
  });

  it('linha do lançamento', () => {
    const abs = { tipo: 'abastecimento', data: '2026-12-17', odometro: 34438, raw: { litros: 9.457 } } as unknown as EventoTimeline;
    expect(linhaLancamento(abs, '2026-12-17')).toBe('Hoje · 34.438 km · 9,5 L');
    const man = {
      tipo: 'manutencao',
      data: '2026-11-10',
      odometro: 34300,
      raw: { servicos: [{ tipo_servico: { nome: 'Óleo' } }, { tipo_servico: { nome: 'Filtro' } }] },
    } as unknown as EventoTimeline;
    expect(linhaLancamento(man, '2026-12-17')).toBe('10/11 · 34.300 km · Óleo, Filtro');
  });

  it('valor curto para gráfico', () => {
    expect(valorCurto(234.47)).toBe('234');
    expect(valorCurto(1234)).toBe('1,2 mil');
    expect(valorCurto(0)).toBe('0');
  });
});
