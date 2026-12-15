import { AlimentoRegistro } from '@app/shared/models/dieta';
import {
  agruparPorRefeicao,
  alimentosDoDia,
  calcularResumoAlimentacao,
  dataNaRefeicao,
  lerCalorias,
  lerMacro,
  montarCopias,
  refeicaoParaRepetir,
  refeicaoPorHorario,
  sugerirAlimentos,
  totalizar,
  validarAlimentoEntrada,
  validarMetaCalorias,
} from './dieta-alimentacao';

const local = (d: number, h = 12, mi = 0) => new Date(2026, 11, d, h, mi);

function al(id: string, data: Date, nome: string, calorias: number, tipo = 'almoco', extra: Partial<AlimentoRegistro> = {}): AlimentoRegistro {
  return {
    id, data_registro: data.toISOString(), tipo_refeicao: tipo, nome, quantidade: null, calorias,
    proteinas: null, carboidratos: null, gorduras: null, id_catalogo: null, gramas: null, ...extra,
  };
}

describe('Dieta — alimentação: leitura e validação', () => {
  it('lê calorias e macros digitados', () => {
    expect(lerCalorias('350')).toBe(350);
    expect(lerCalorias('1.200')).toBe(1200);
    expect(lerCalorias('')).toBeNull();
    expect(lerCalorias('12,5')).toBeNull();
    expect(lerMacro('')).toBeUndefined();
    expect(lerMacro('12,5')).toBe(12.5);
    expect(lerMacro('1,25')).toBeNull();
  });

  it('valida o alimento', () => {
    const agora = local(16, 20);
    const ok = { tipo: 'almoco' as const, nome: 'Arroz', quantidade: '1 prato', calorias: 300, proteinas: null, carboidratos: 60, gorduras: null, dataRegistro: local(16, 12) };
    expect(validarAlimentoEntrada(ok, agora)).toBeNull();
    expect(validarAlimentoEntrada({ ...ok, nome: '  ' }, agora)).toContain('alimento');
    expect(validarAlimentoEntrada({ ...ok, calorias: 5001 }, agora)).toContain('calorias');
    expect(validarAlimentoEntrada({ ...ok, calorias: 0 }, agora)).toBeNull(); // água, café sem açúcar
    expect(validarAlimentoEntrada({ ...ok, carboidratos: -1 }, agora)).toContain('carboidratos');
    expect(validarAlimentoEntrada({ ...ok, dataRegistro: local(17) }, agora)).toContain('futuro');
    expect(validarAlimentoEntrada({ ...ok, tipo: 'brunch' as never }, agora)).toContain('refeição');
  });

  it('valida a meta diária', () => {
    expect(validarMetaCalorias(2000)).toBeNull();
    expect(validarMetaCalorias(799)).toContain('entre');
    expect(validarMetaCalorias(6001)).toContain('entre');
  });

  it('sugere a refeição pelo horário e o horário pela refeição', () => {
    expect(refeicaoPorHorario(local(16, 7))).toBe('cafe_manha');
    expect(refeicaoPorHorario(local(16, 12, 30))).toBe('almoco');
    expect(refeicaoPorHorario(local(16, 16))).toBe('lanche');
    expect(refeicaoPorHorario(local(16, 20))).toBe('jantar');
    expect(refeicaoPorHorario(local(16, 23))).toBe('ceia');
    expect(refeicaoPorHorario(local(16, 2))).toBe('ceia');
    const d = dataNaRefeicao('2026-12-10', 'jantar');
    expect([d.getDate(), d.getHours()]).toEqual([10, 20]);
  });
});

describe('Dieta — alimentação: dia, totais e sugestões', () => {
  const registros = [
    al('5', local(16, 20), 'Pão francês', 140, 'jantar'),
    al('4', local(16, 12), 'Arroz', 300, 'almoco', { carboidratos: 60.25, proteinas: 5 }),
    al('3', local(16, 7), 'Pão francês', 150, 'cafe_manha'),
    al('2', local(15, 23, 50), 'Chocolate', 200, 'ceia'),
    al('1', local(14, 8), 'pao frances', 140, 'cafe_manha'),
  ];

  it('separa os alimentos por dia local (23h50 fica no dia anterior)', () => {
    expect(alimentosDoDia(registros, '2026-12-16').map((r) => r.id)).toEqual(['3', '4', '5']);
    expect(alimentosDoDia(registros, '2026-12-15').map((r) => r.id)).toEqual(['2']);
  });

  it('totaliza calorias e macros', () => {
    const t = totalizar(alimentosDoDia(registros, '2026-12-16'));
    expect(t.calorias).toBe(590);
    expect(t.carboidratos).toBe(60.3);
    expect(t.temMacros).toBeTrue();
    expect(totalizar([]).temMacros).toBeFalse();
  });

  it('agrupa sempre nas 5 refeições', () => {
    const g = agruparPorRefeicao(alimentosDoDia(registros, '2026-12-16'));
    expect(g.length).toBe(5);
    expect(g.map((x) => x.calorias)).toEqual([150, 300, 0, 140, 0]);
  });

  it('sugestões: sem duplicar nomes, mais frequentes primeiro, valores da vez mais recente', () => {
    const s = sugerirAlimentos(registros, '');
    expect(s[0]!.nome).toBe('Pão francês');
    expect(s[0]!.vezes).toBe(3);
    expect(s[0]!.calorias).toBe(140);
    expect(sugerirAlimentos(registros, 'choc').map((x) => x.nome)).toEqual(['Chocolate']);
    expect(sugerirAlimentos(registros, 'PAO').length).toBe(1);
  });

  it('resumo do dashboard ignora datas futuras na semana', () => {
    const agora = local(16, 21);
    const r = calcularResumoAlimentacao([...registros, al('9', local(18), 'Futuro', 100)], 2000, agora);
    expect(r.hoje.calorias).toBe(590);
    expect(r.diasRegistradosSemana).toBe(3); // 14, 15 e 16 (seg a qua)
    expect(r.metaCalorias).toBe(2000);
  });
});

describe('Dieta — alimentação: repetir refeição', () => {
  const regs = [
    al('a', local(14, 7, 40), 'Pão', 150, 'cafe_manha'),
    al('b', local(14, 7, 45), 'Café com leite', 90, 'cafe_manha', { id_catalogo: 'cat1', gramas: 200 }),
    al('c', local(11, 12), 'Arroz', 192, 'almoco'),
    al('d', local(3, 12), 'Feijão', 76, 'almoco'),
  ];

  it('acha a refeição mais recente do mesmo tipo nos 7 dias anteriores', () => {
    const r = refeicaoParaRepetir(regs, '2026-12-15', 'cafe_manha');
    expect(r?.dia).toBe('2026-12-14');
    expect(r?.itens.map((x) => x.nome)).toEqual(['Pão', 'Café com leite']);
    expect(r?.calorias).toBe(240);
    expect(refeicaoParaRepetir(regs, '2026-12-15', 'almoco')?.dia).toBe('2026-12-11');
    expect(refeicaoParaRepetir(regs, '2026-12-15', 'jantar')).toBeNull();
    // Feijão do dia 3 está a mais de 7 dias do dia 11
    expect(refeicaoParaRepetir(regs, '2026-12-11', 'almoco')).toBeNull();
  });

  it('copia valores e vínculo com o catálogo, no horário da refeição', () => {
    const itens = refeicaoParaRepetir(regs, '2026-12-15', 'cafe_manha')!.itens;
    const copias = montarCopias(itens, '2026-12-15', 'cafe_manha', local(15, 10));
    expect(copias.length).toBe(2);
    expect(copias[1]).toEqual(jasmine.objectContaining({ nome: 'Café com leite', calorias: 90, idCatalogo: 'cat1', gramas: 200, tipo: 'cafe_manha' }));
    expect(copias[0]!.dataRegistro.getHours()).toBe(7);
  });

  it('não grava no futuro: usa agora se o horário da refeição ainda não chegou', () => {
    const agora = local(15, 9, 0);
    const copias = montarCopias([al('x', local(14, 19), 'Sopa', 200, 'jantar')], '2026-12-15', 'jantar', agora);
    expect(copias[0]!.dataRegistro.getTime()).toBe(agora.getTime());
  });
});
