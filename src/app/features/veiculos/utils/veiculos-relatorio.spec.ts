import { Abastecimento, ManutencaoDetalhada } from '@app/shared/models/veiculo';
import {
  HistoricoVeiculo,
  agruparPorMes,
  consumoGeral,
  eventosDoHistorico,
  evolucaoMensal,
  gastosPorServico,
  intervaloMes,
  relatorioDoMes,
} from './veiculos-relatorio';

let seq = 0;
const ab = (data: string, odometro: number, litros: number, cheio: boolean, valor = litros * 6): Abastecimento => ({
  id: ++seq,
  id_veiculo: 2,
  data,
  odometro,
  litros,
  valor_total: valor,
  valor_litro: valor / litros,
  completou_tanque: cheio,
});
const man = (data: string, odometro: number, servicos: Array<[number, string, number]>): ManutencaoDetalhada => ({
  id: ++seq,
  id_veiculo: 2,
  data,
  odometro,
  valor_total: servicos.reduce((s, x) => s + x[2], 0),
  servicos: servicos.map(([id, nome, valor]) => ({
    id_manutencao: seq,
    id_tipo_servico: id,
    valor_servico: valor,
    tipo_servico: { id, nome },
  })),
});

const h: HistoricoVeiculo = {
  abastecimentos: [
    ab('2026-10-21', 33936, 10, true, 60),
    ab('2026-10-23', 33995, 3.4, false, 20),
    ab('2026-11-16', 34438, 9.5, true, 54),
    ab('2026-12-02', 34700, 9, true, 54),
  ],
  manutencoes: [
    man('2026-11-10', 34300, [[1, 'Troca de óleo', 140], [2, 'Filtro', 40]]),
    man('2026-12-05', 34750, [[1, 'Troca de óleo', 150]]),
  ],
};

describe('veiculos-relatorio', () => {
  it('intervalo do mês, inclusive fevereiro', () => {
    expect(intervaloMes({ ano: 2026, mes: 1 })).toEqual({ inicio: '2026-02-01', fim: '2026-02-28' });
    expect(intervaloMes({ ano: 2026, mes: 11 }).fim).toBe('2026-12-31');
  });

  it('relatório do mês usa o histórico para o consumo', () => {
    const r = relatorioDoMes(h, { ano: 2026, mes: 10 });
    expect(r.combustivel.totalGasto).toBe(54);
    expect(r.combustivel.trechos.length).toBe(1);
    expect(r.combustivel.trechos[0].litros).toBeCloseTo(12.9, 5);
    expect(r.manutencao.totalGasto).toBe(180);
    expect(r.totalGeral).toBe(234);
  });

  it('gasto por serviço soma e ordena', () => {
    const g = gastosPorServico(h.manutencoes);
    expect(g.qtdManutencoes).toBe(2);
    expect(g.qtdServicos).toBe(3);
    expect(g.porCategoria[0].nome).toBe('Troca de óleo');
    expect(g.porCategoria[0].total).toBe(290);
    expect(g.porCategoria[0].percentual).toBeCloseTo((290 / 330) * 100, 5);
  });

  it('evolução dos últimos meses (mais antigo primeiro)', () => {
    const ev = evolucaoMensal(h, { ano: 2026, mes: 11 }, 3);
    expect(ev.map((m) => m.rotulo)).toEqual(['out', 'nov', 'dez']);
    expect(ev[0].combustivel).toBe(80);
    expect(ev[0].consumoKmL).toBeNull();
    expect(ev[1].total).toBe(234);
    expect(ev[1].consumoKmL!).toBeCloseTo(502 / 12.9, 5);
    expect(ev[2].manutencao).toBe(150);
    expect(ev[2].consumoKmL!).toBeCloseTo(262 / 9, 5);
  });

  it('consumo geral pondera todos os trechos', () => {
    expect(consumoGeral(h)!).toBeCloseTo((502 + 262) / (12.9 + 9), 5);
    expect(consumoGeral({ abastecimentos: [], manutencoes: [] })).toBeNull();
  });

  it('lista do histórico com filtro e grupos por mês', () => {
    const todos = eventosDoHistorico(h);
    expect(todos.length).toBe(6);
    expect(todos[0].data).toBe('2026-12-05');
    expect(eventosDoHistorico(h, 'manutencao').length).toBe(2);
    expect(eventosDoHistorico(h, 'abastecimento').every((e) => e.tipo === 'abastecimento')).toBeTrue();

    const grupos = agruparPorMes(todos);
    expect(grupos.map((g) => g.rotulo)).toEqual(['Dezembro de 2026', 'Novembro de 2026', 'Outubro de 2026']);
    expect(grupos[1].total).toBe(234);
    expect(grupos[2].itens.length).toBe(2);
  });
});
