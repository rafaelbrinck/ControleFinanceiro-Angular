import { MoedaPipe } from '@app/shared/pipes/moeda.pipe';
import {
  FILTROS_VAZIOS,
  agruparPorDia,
  arvoreCategorias,
  capitalizar,
  faturaDoCartao,
  filtrarExtrato,
  formatarValorCampo,
  paraInputData,
  rotuloDia,
  valorDosDigitos,
} from './negocios-extrato';

const dez = { ano: 2026, mes: 11 };
const lista = [
  { id: 1, nome: 'Água mineral', tipo: 'Saida', valor: 10, data: '2026-12-01', categoria: 5, cat: 'Mercado', cartao_id: 2 },
  { id: 2, nome: 'Venda', tipo: 'Entrada', valor: 100, data: '2026-12-01', categoria: 9, cat: 'Vendas' },
  { id: 3, nome: 'Luz', tipo: 'Saida', valor: 80.5, data: '2026-12-03T15:00:00', categoria: 6, cat: 'Contas' },
  { id: 4, nome: 'Antiga', tipo: 'Saida', valor: 1, data: '2026-11-30', categoria: 6 },
];

describe('Negócios — Financeiro', () => {
  it('filtra pelo mês, tipo, categoria, cartão e busca sem acento', () => {
    expect(filtrarExtrato(lista, dez, FILTROS_VAZIOS).map((t) => t.id)).toEqual([1, 2, 3]);
    expect(filtrarExtrato(lista, dez, { ...FILTROS_VAZIOS, tipo: 'Saida' }).map((t) => t.id)).toEqual([1, 3]);
    expect(filtrarExtrato(lista, dez, { ...FILTROS_VAZIOS, busca: 'agua' }).map((t) => t.id)).toEqual([1]);
    expect(filtrarExtrato(lista, dez, { ...FILTROS_VAZIOS, busca: 'contas' }).map((t) => t.id)).toEqual([3]);
    expect(filtrarExtrato(lista, dez, { ...FILTROS_VAZIOS, categoriaId: 9 }).map((t) => t.id)).toEqual([2]);
    expect(filtrarExtrato(lista, dez, { ...FILTROS_VAZIOS, cartaoId: 2 }).map((t) => t.id)).toEqual([1]);
  });

  it('agrupa por dia com o saldo do dia', () => {
    const g = agruparPorDia(filtrarExtrato(lista, dez, FILTROS_VAZIOS));
    expect(g.map((x) => x.chave)).toEqual(['2026-12-03', '2026-12-01']);
    expect(g[1]!.totalDia).toBe(90);
    expect(g[1]!.itens.map((t) => t.id)).toEqual([2, 1]);
  });

  it('rótulos de dia amigáveis', () => {
    const hoje = new Date(2026, 11, 15, 9);
    expect(rotuloDia(new Date(2026, 11, 15), hoje)).toBe('Hoje');
    expect(rotuloDia(new Date(2026, 11, 14), hoje)).toBe('Ontem');
    expect(rotuloDia(new Date(2026, 11, 10), hoje)).toContain('10 de dezembro');
  });

  it('campo de data e máscara de valor', () => {
    expect(paraInputData('2026-12-01')).toBe('2026-12-01');
    expect(paraInputData(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(paraInputData(null)).toBe('');
    expect(valorDosDigitos('R$ 1.234,56')).toBe(1234.56);
    expect(valorDosDigitos('')).toBe(0);
    expect(formatarValorCampo(1234.5)).toBe('1.234,50');
    expect(formatarValorCampo(0)).toBe('');
  });

  it('fatura do cartão no mês', () => {
    expect(faturaDoCartao(lista, 2, 20, dez)).toEqual({ gasto: 10, disponivel: 10, uso: 50, nivel: 'atencao' });
    expect(faturaDoCartao(lista, 2, 0, dez).uso).toBe(0);
    expect(faturaDoCartao(lista, 2, 5, dez).uso).toBe(100);
  });

  it('árvore de categorias por tipo, órfãs viram principais', () => {
    const cats = [
      { id: 1, nome: 'Moradia', tipo: 'Transacao' },
      { id: 2, nome: 'Aluguel', tipo: 'Transacao', categoria_mae: 1 },
      { id: 3, nome: 'Água', tipo: 'Transacao', categoria_mae: 1 },
      { id: 4, nome: 'Perdida', tipo: 'Transacao', categoria_mae: 99 },
      { id: 5, nome: 'Camisetas', tipo: 'Produto' },
    ];
    const a = arvoreCategorias(cats, 'Transacao');
    expect(a.map((x) => x.categoria.nome)).toEqual(['Moradia', 'Perdida']);
    expect(a[0]!.filhas.map((f) => f.nome)).toEqual(['Água', 'Aluguel']);
    expect(capitalizar('  conta   MEI ')).toBe('Conta MEI');
  });

  it('formatador de moeda mantém os centavos', () => {
    const p = new MoedaPipe();
    expect(p.transform(86.4)).toMatch(/86,40$/);
    expect(p.transform('12.9')).toMatch(/12,90$/);
    expect(p.transform(0)).toBe('');
    expect(p.transform(undefined)).toBe('');
  });
});
