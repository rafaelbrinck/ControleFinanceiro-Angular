import { CatalogoAlimento, CatalogoEntrada } from '@app/shared/models/dieta';
import {
  calcularPorQuantidade,
  descreverQuantidade,
  escaparLike,
  lerDecimal,
  normalizarNomeAlimento,
  ordenarResultados,
  seloOrigem,
  validarCatalogoEntrada,
} from './dieta-catalogo';

function item(nome: string, extra: Partial<CatalogoAlimento> = {}): CatalogoAlimento {
  return {
    id: nome, nome, categoria: 'cereais', unidade: 'g', kcal_100: 128,
    proteinas_100: 2.5, carboidratos_100: 28.1, gorduras_100: 0.2,
    porcao_nome: '1 colher de servir', porcao_quantidade: 45, origem: 'base', criado_por: null, ...extra,
  };
}

const entrada = (e: Partial<CatalogoEntrada> = {}): CatalogoEntrada => ({
  nome: 'Pão integral Marca X', categoria: 'cereais', unidade: 'g', kcal100: 250,
  proteinas100: 10, carboidratos100: 45, gorduras100: 3, porcaoNome: '1 fatia', porcaoQuantidade: 25, ...e,
});

describe('Dieta — catálogo: busca e nomes', () => {
  it('normaliza como o banco (sem acento, minúsculas, espaços simples)', () => {
    expect(normalizarNomeAlimento('  Pão   FRANCÊS ')).toBe('pao frances');
    expect(normalizarNomeAlimento('Açaí na Tigela')).toBe('acai na tigela');
    expect(normalizarNomeAlimento('Grão-de-bico')).toBe('grao-de-bico');
  });

  it('escapa curingas do LIKE', () => {
    expect(escaparLike('50%_x')).toBe('50\\%\\_x');
  });

  it('ordena: começa com o termo, base antes de comunidade, depois nome', () => {
    const lista = [
      item('Feijão com arroz'),
      item('Arroz integral cozido', { origem: 'comunidade' }),
      item('Arroz branco cozido'),
      item('Arroz integral cozido (base)'),
    ];
    expect(ordenarResultados(lista, 'arroz').map((c) => c.nome)).toEqual([
      'Arroz branco cozido',
      'Arroz integral cozido (base)',
      'Arroz integral cozido',
      'Feijão com arroz',
    ]);
  });
  it('TACO conta como referência na ordenação e tem selo com a fonte', () => {
    const lista = [item('Arroz, tipo 1, cozido (meu)', { origem: 'comunidade' }), item('Arroz, tipo 1, cozido', { origem: 'taco' })];
    expect(ordenarResultados(lista, 'arroz')[0]!.origem).toBe('taco');
    expect(seloOrigem('taco')).toBe('TACO');
    expect(seloOrigem('taco', true)).toContain('NEPA/UNICAMP');
    expect(seloOrigem('comunidade')).toBe('Comunidade');
  });
});

describe('Dieta — catálogo: cálculo por quantidade', () => {
  it('calcula calorias e macros proporcionais', () => {
    const v = calcularPorQuantidade(item('Arroz'), 150);
    expect(v.calorias).toBe(192);
    expect(v.proteinas).toBe(3.8);
    expect(v.carboidratos).toBe(42.2);
    expect(v.gorduras).toBe(0.3);
  });

  it('macros ausentes continuam ausentes', () => {
    const v = calcularPorQuantidade(item('X', { proteinas_100: null }), 100);
    expect(v.proteinas).toBeNull();
  });

  it('descreve a quantidade com porção', () => {
    const i = item('Arroz');
    expect(descreverQuantidade(i, 90, 2)).toBe('2 × 1 colher de servir (90 g)');
    expect(descreverQuantidade(i, 45, 1)).toBe('1 colher de servir (45 g)');
    expect(descreverQuantidade(i, 22.5, 0.5)).toBe('0,5 × 1 colher de servir (22,5 g)');
    expect(descreverQuantidade(i, 130, null)).toBe('130 g');
  });

  it('lê números com vírgula ou ponto', () => {
    expect(lerDecimal('150')).toBe(150);
    expect(lerDecimal('12,5')).toBe(12.5);
    expect(lerDecimal('12.5')).toBe(12.5);
    expect(lerDecimal('12,55')).toBeNull();
    expect(lerDecimal('')).toBeNull();
    expect(lerDecimal('-3')).toBeNull();
  });
});

describe('Dieta — catálogo: validação do cadastro', () => {
  it('aceita um cadastro completo e um sem porção/macros', () => {
    expect(validarCatalogoEntrada(entrada())).toBeNull();
    expect(
      validarCatalogoEntrada(entrada({ proteinas100: null, carboidratos100: null, gorduras100: null, porcaoNome: null, porcaoQuantidade: null })),
    ).toBeNull();
  });

  it('recusa valores impossíveis', () => {
    expect(validarCatalogoEntrada(entrada({ nome: 'A' }))).toContain('nome');
    expect(validarCatalogoEntrada(entrada({ kcal100: 950 }))).toContain('calorias');
    expect(validarCatalogoEntrada(entrada({ proteinas100: 60, carboidratos100: 50 }))).toContain('soma');
    expect(validarCatalogoEntrada(entrada({ porcaoQuantidade: null }))).toContain('porção');
    expect(validarCatalogoEntrada(entrada({ categoria: 'xyz' as never }))).toContain('categoria');
  });
});
