import { ItemLista } from './lista-compras';
import { ItemNota, chaveAcessoValida, descreverQuantidadeNota, palavras, parametroDoQr, sugerirMarcacoes } from './nota-fiscal';

// Chaves fictícias (dígito verificador calculado à parte).
const RS = '43261212345678000199650010000001231000000013';
const SP = '35261212345678000199650010000001231000000011';
const NFE_55 = '43261212345678000199550010000001231000000010';

const lista = (id: string, nome: string, comprado = false): ItemLista => ({
  id, id_familia: 1, nome, quantidade: null, origem: 'avulso', semana: null, comprado,
  comprado_por: null, comprado_em: null, criado_por: 'u1', created_at: '2026-12-15T10:00:00Z',
});
const nota = (nome: string): ItemNota => ({ codigo: null, nome, quantidade: 1, unidade: 'UND', valorUnitario: 1, valorTotal: 1 });

describe('Casa — nota fiscal (NFC-e)', () => {
  it('confere o dígito verificador da chave', () => {
    expect(chaveAcessoValida(RS)).toBeTrue();
    expect(chaveAcessoValida(RS.slice(0, 43) + '4')).toBeFalse();
    expect(chaveAcessoValida('123')).toBeFalse();
  });

  it('aceita o link do QR ou só o parâmetro', () => {
    const link = `https://dfe-portal.svrs.rs.gov.br/Dfe/QrCodeNFce?p=${RS}%7C2%7C1%7C1%7CABCDEF0123456789ABCDEF0123456789ABCDEF01`;
    const r = parametroDoQr(link);
    expect(r).toEqual({ ok: true, p: `${RS}|2|1|1|ABCDEF0123456789ABCDEF0123456789ABCDEF01`, chave: RS });
    expect(parametroDoQr(`  ${RS}|2|1|1|ABC  `).ok).toBeTrue();
  });

  it('recusa o que não é NFC-e do RS, com mensagem clara', () => {
    expect(parametroDoQr('')).toEqual({ ok: false, erro: jasmine.stringContaining('QR') });
    expect(parametroDoQr('https://exemplo.com/?q=1')).toEqual({ ok: false, erro: jasmine.stringContaining('não parece') });
    expect(parametroDoQr(`${RS.slice(0, 43)}9|2|1|1|ABC`)).toEqual({ ok: false, erro: jasmine.stringContaining('não é') });
    expect(parametroDoQr(`${NFE_55}|2|1|1|ABC`)).toEqual({ ok: false, erro: jasmine.stringContaining('consumidor') });
    expect(parametroDoQr(`${SP}|2|1|1|ABC`)).toEqual({ ok: false, erro: jasmine.stringContaining('Rio Grande do Sul') });
    // Nada de texto solto depois da chave (só o formato do QR).
    expect(parametroDoQr(`${RS}|2|1|1|<script>`).ok).toBeFalse();
  });

  it('separa palavras sem acento, números e preparo', () => {
    expect(palavras('Pão de forma 500g')).toEqual(['pao', 'forma']);
    expect(palavras('Arroz, tipo 1, cozido')).toEqual(['arroz']);
    expect(palavras('DET.LIQ.YPE')).toEqual(['det', 'liq', 'ype']);
  });

  it('sugere itens da lista que vieram na nota (abreviações do cupom)', () => {
    const itensNota = [nota('PAO FORMA PULLMAN'), nota('DET.LIQ.YPE'), nota('LEITE UHT INTEGRAL'), nota('ARROZ TIO JOAO 5KG')];
    const r = sugerirMarcacoes(
      [lista('a', 'Pão de forma'), lista('b', 'Detergente'), lista('c', 'leite'), lista('d', 'Arroz, tipo 1, cozido'), lista('e', 'Papel higiênico')],
      itensNota,
    );
    expect(r.get('a')).toBe(0);
    expect(r.get('b')).toBe(1);
    expect(r.get('c')).toBe(2);
    expect(r.get('d')).toBe(3);
    expect(r.has('e')).toBeFalse();
  });

  it('não sugere itens já comprados e usa cada produto da nota uma vez só', () => {
    const r = sugerirMarcacoes([lista('a', 'Leite', true), lista('b', 'Leite'), lista('c', 'Leite')], [nota('LEITE UHT')]);
    expect(r.has('a')).toBeFalse();
    expect(r.size).toBe(1);
  });

  it('prefere o produto que casa mais palavras', () => {
    const r = sugerirMarcacoes([lista('a', 'Leite condensado')], [nota('LEITE UHT'), nota('LEITE COND MOCOCA')]);
    expect(r.get('a')).toBe(1);
  });

  it('descreve a quantidade', () => {
    expect(descreverQuantidadeNota({ ...nota('x'), quantidade: 2.965, unidade: 'KG' })).toBe('2,965 kg');
    expect(descreverQuantidadeNota({ ...nota('x'), quantidade: 3, unidade: null })).toBe('3');
  });
});
