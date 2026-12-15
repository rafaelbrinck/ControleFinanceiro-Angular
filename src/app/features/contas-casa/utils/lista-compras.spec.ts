import { ItemLista, filtrarLista, interpretarDigitado, itemRepetido, separarLista, validarItem } from './lista-compras';

const item = (p: Partial<ItemLista>): ItemLista => ({
  id: Math.random().toString(),
  id_familia: 1,
  nome: 'Leite',
  quantidade: null,
  origem: 'avulso',
  semana: null,
  comprado: false,
  comprado_por: null,
  comprado_em: null,
  criado_por: 'u1',
  created_at: '2026-12-15T10:00:00Z',
  ...p,
});

describe('Casa — lista de compras', () => {
  it('valida nome e quantidade', () => {
    expect(validarItem('  ', '')).toContain('Escreva');
    expect(validarItem('x'.repeat(81), '')).toContain('80');
    expect(validarItem('Leite', 'x'.repeat(41))).toContain('40');
    expect(validarItem('Leite', '2')).toBeNull();
  });

  it('entende quantidade no começo ou no fim do que foi digitado', () => {
    expect(interpretarDigitado('2 leite')).toEqual({ nome: 'leite', quantidade: '2' });
    expect(interpretarDigitado('café 500g')).toEqual({ nome: 'café', quantidade: '500g' });
    expect(interpretarDigitado('1,5 kg  de frango')).toEqual({ nome: 'frango', quantidade: '1,5 kg' });
    expect(interpretarDigitado('Detergente')).toEqual({ nome: 'Detergente', quantidade: '' });
    // Só um número fica como nome (não há o que comprar "de")
    expect(interpretarDigitado('7 grãos')).toEqual({ nome: 'grãos', quantidade: '7' });
    expect(interpretarDigitado('123')).toEqual({ nome: '123', quantidade: '' });
  });

  it('separa o que falta do que já foi comprado', () => {
    const lista = [
      item({ nome: 'B', created_at: '2026-12-15T11:00:00Z' }),
      item({ nome: 'A', created_at: '2026-12-15T09:00:00Z' }),
      item({ nome: 'C', comprado: true, comprado_em: '2026-12-15T12:00:00Z' }),
      item({ nome: 'D', comprado: true, comprado_em: '2026-12-15T13:00:00Z' }),
    ];
    const r = separarLista(lista);
    expect(r.faltam.map((i) => i.nome)).toEqual(['A', 'B']);
    expect(r.comprados.map((i) => i.nome)).toEqual(['D', 'C']);
  });

  it('acha repetido ignorando acento e maiúscula, só entre os que faltam', () => {
    const lista = [item({ nome: 'Açúcar' }), item({ nome: 'Pão', comprado: true })];
    expect(itemRepetido(lista, 'acucar ')).not.toBeNull();
    expect(itemRepetido(lista, 'pão')).toBeNull();
    expect(filtrarLista(lista, 'acu').length).toBe(1);
    expect(filtrarLista(lista, '').length).toBe(2);
  });
});
