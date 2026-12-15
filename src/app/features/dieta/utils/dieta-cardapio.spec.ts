import { CatalogoAlimento } from '@app/shared/models/dieta';
import {
  CardapioItem,
  copiarDia,
  copiarSemana,
  diasDaSemana,
  entradaDoCatalogo,
  formatarQuantidadeCompra,
  listaDoCardapio,
  paraAlimentacao,
  podeMarcarComido,
  refeicoesDoDia,
  rotuloSemana,
  segundaDe,
  totalizarPlano,
} from './dieta-cardapio';

let seq = 0;
const item = (p: Partial<CardapioItem>): CardapioItem => ({
  id: `i${++seq}`,
  dia: '2026-12-14',
  tipo_refeicao: 'almoco',
  id_catalogo: 'arroz',
  nome: 'Arroz cozido',
  unidade: 'g',
  gramas: 150,
  quantidade: '150 g',
  calorias: 192,
  proteinas: 3.8,
  carboidratos: 42,
  gorduras: 0.3,
  created_at: `2026-12-10T10:00:0${seq % 10}Z`,
  ...p,
});

describe('Dieta — cardápio da semana', () => {
  it('semana começa na segunda e tem 7 dias', () => {
    expect(segundaDe('2026-12-17')).toBe('2026-12-14'); // quinta → segunda
    expect(segundaDe('2026-12-20')).toBe('2026-12-14'); // domingo → mesma semana
    expect(segundaDe('2026-12-14')).toBe('2026-12-14');
    const dias = diasDaSemana('2026-12-28');
    expect(dias.map((d) => d.curto)).toEqual(['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']);
    expect(dias.at(-1)!.dia).toBe('2027-01-03'); // vira o ano
    expect(rotuloSemana('2026-12-14')).toMatch(/^14 dez – 20 dez$/);
  });

  it('calcula o item a partir do catálogo e da quantidade', () => {
    const cat: CatalogoAlimento = {
      id: 'c1', nome: 'Banana prata', categoria: 'Frutas', unidade: 'g', kcal_100: 98, proteinas_100: 1.3,
      carboidratos_100: 26, gorduras_100: 0.1, porcao_nome: '1 unidade', porcao_quantidade: 70, origem: 'taco', criado_por: null,
    };
    const e = entradaDoCatalogo(cat, 140, 2, '2026-12-15', 'lanche');
    expect(e.calorias).toBe(137);
    expect(e.proteinas).toBe(1.8);
    expect(e.quantidade).toBe('2 × 1 unidade (140 g)');
    expect(e.id_catalogo).toBe('c1');
  });

  it('agrupa o dia nas 5 refeições e totaliza', () => {
    const itens = [item({}), item({ tipo_refeicao: 'cafe_manha', calorias: 100, proteinas: null }), item({ dia: '2026-12-15' })];
    const r = refeicoesDoDia(itens, '2026-12-14');
    expect(r.map((x) => x.tipo)).toEqual(['cafe_manha', 'almoco', 'lanche', 'jantar', 'ceia']);
    expect(r[1]!.itens.length).toBe(1);
    expect(totalizarPlano(itens.slice(0, 2))).toEqual({ calorias: 292, proteinas: 3.8, itens: 2 });
  });

  it('copia um dia e uma semana sem levar o id', () => {
    const itens = [item({ dia: '2026-12-14' }), item({ dia: '2026-12-20', tipo_refeicao: 'jantar' }), item({ dia: '2026-12-21' })];
    const dia = copiarDia(itens, '2026-12-14', '2026-12-16');
    expect(dia.length).toBe(1);
    expect(dia[0]!.dia).toBe('2026-12-16');
    expect('id' in dia[0]!).toBeFalse();
    const semana = copiarSemana(itens, '2026-12-14', '2026-12-21');
    expect(semana.map((s) => s.dia)).toEqual(['2026-12-21', '2026-12-27']); // seg→seg, dom→dom; o da semana seguinte fica de fora
  });

  it('"Comi isto" só para hoje ou dias passados, e nunca no futuro', () => {
    const agora = new Date(2026, 11, 15, 10, 0); // 15/12 10h
    expect(podeMarcarComido('2026-12-15', agora)).toBeTrue();
    expect(podeMarcarComido('2026-12-14', agora)).toBeTrue();
    expect(podeMarcarComido('2026-12-16', agora)).toBeFalse();
    // Almoço de hoje (12h30) às 10h → registra agora
    const hoje = paraAlimentacao([item({})], '2026-12-15', 'almoco', agora);
    expect(hoje[0]!.dataRegistro.getTime()).toBe(agora.getTime());
    // Almoço de ontem → no horário típico
    const ontem = paraAlimentacao([item({})], '2026-12-14', 'almoco', agora);
    expect(ontem[0]!.dataRegistro.getHours()).toBe(12);
    expect(ontem[0]!.idCatalogo).toBe('arroz');
    expect(ontem[0]!.gramas).toBe(150);
  });

  it('lista de compras soma a semana por alimento', () => {
    const itens = [
      item({ dia: '2026-12-14', gramas: 150 }),
      item({ dia: '2026-12-16', gramas: 200 }),
      item({ dia: '2026-12-15', id_catalogo: null, nome: 'Café', unidade: 'ml', gramas: 600 }),
      item({ dia: '2026-12-17', id_catalogo: null, nome: 'café ', unidade: 'ml', gramas: 600 }),
      item({ dia: '2026-12-22', gramas: 999 }), // outra semana
    ];
    expect(listaDoCardapio(itens, '2026-12-14')).toEqual([
      { nome: 'Arroz cozido', quantidade: '350 g', vezes: 2 },
      { nome: 'Café', quantidade: '1,2 L', vezes: 2 },
    ]);
  });

  it('formata quantidades de compra', () => {
    expect(formatarQuantidadeCompra(450, 'g')).toBe('450 g');
    expect(formatarQuantidadeCompra(1250, 'g')).toBe('1,25 kg');
    expect(formatarQuantidadeCompra(1000, 'ml')).toBe('1 L');
    expect(formatarQuantidadeCompra(72.6, 'g')).toBe('73 g');
  });
});
