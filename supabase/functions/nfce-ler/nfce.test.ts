// Testes das regras puras da leitura de NFC-e.
// Rodar: node --test supabase/functions/nfce-ler/nfce.test.ts
// A página abaixo é FICTÍCIA, montada no mesmo formato da consulta da SEFAZ-RS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chaveAcessoValida, decodificar, lerNota, numeroBr, validarParametro } from './nfce.ts';

const CHAVE = '43261212345678000199650010000001231000000013';

const item = (n: number, nome: string, cod: string, qtd: string, un: string, unit: string, total: string) => `
  <tr id="Item + ${n}"><td valign="top"><span class="txtTit">${nome}</span><span class="RCod">
    (C&#243;digo:
    ${cod}
    )
  </span><br /><span class="Rqtd"><strong>Qtde.:</strong>${qtd}</span><span class="RUN"><strong>UN: </strong>${un}</span><span class="RvlUnit"><strong>Vl. Unit.:</strong>
    &nbsp;
    ${unit}</span></td><td align="right" valign="top" class="txtTit noWrap">
    Vl. Total
    <br /><span class="valor">${total}</span></td></tr>`;

const PAGINA = `<html><body>
<div id="conteudo"><div class="txtCenter"><div id="u20" class="txtTopo">MERCADO EXEMPLO LTDA</div>
<div class="text">CNPJ: 12.345.678/0001-99</div><div class="text">RUA EXEMPLO, 1, CENTRO, PORTO ALEGRE, RS</div></div>
<table border="0" align="center" cellpadding="0" cellspacing="0" id="tabResult" data-filter="true">
${item(1, 'SAC INST.BIO 60X70', 'AR000001', '4', 'UND9', '0,3', '1,20')}
${item(2, 'BATATA LAVADA', 'AR000002', '2,965', 'KG9', '4,99', '14,80')}
${item(3, 'CAF&#201; PILAO 500G', 'AR000003', '1', 'PCT9', '1.020,00', '1.020,00')}
</table>
<div id="totalNota" class="txtRight"><div id="linhaTotal"><label>Qtd. total de itens:</label><span class="totalNumb">3</span></div>
<div id="linhaTotal"><label>Valor total R$:</label><span class="totalNumb">1.036,00</span></div>
<div id="linhaTotal"><label>Descontos R$:</label><span class="totalNumb">6,00</span></div>
<div id="linhaTotal" class="linhaShade"><label>Valor a pagar R$:</label><span class="totalNumb txtMax">1.030,00</span></div></div>
<div id="infos"><h4>Informa&#231;&#245;es gerais da Nota</h4><ul><li><strong>N&#250;mero: </strong>123 <strong>S&#233;rie: </strong>1
<strong>Emiss&#227;o: </strong>11/11/2026 18:58:10 - Via Consumidor 2</li></ul>
<h4>Consumidor</h4><ul><li><strong>CPF: </strong>000.000.000-00</li><li><strong>Nome: </strong>FULANO DE TAL</li></ul></div>
</div></body></html>`;

test('dígito verificador', () => {
  assert.equal(chaveAcessoValida(CHAVE), true);
  assert.equal(chaveAcessoValida(CHAVE.slice(0, 43) + '0'), false);
});

test('só aceita NFC-e do RS e monta o endereço sozinho', () => {
  const ok = validarParametro(`${CHAVE}|2|1|1|ABCDEF0123`);
  assert.deepEqual(ok, {
    ok: true,
    chave: CHAVE,
    url: `https://dfe-portal.svrs.rs.gov.br/Dfe/QrCodeNFce?p=${CHAVE}%7C2%7C1%7C1%7CABCDEF0123`,
  });
  assert.equal(validarParametro('https://evil.example/').ok, false);
  assert.equal(validarParametro(`${CHAVE}|2|1|1|x/../../etc`).ok, false);
  assert.equal(validarParametro(123).ok, false);
  assert.equal(validarParametro('35261212345678000199650010000001231000000011|2|1|1|AB').ok, false);
});

test('números no formato brasileiro', () => {
  assert.equal(numeroBr('1.234,56'), 1234.56);
  assert.equal(numeroBr('0,3'), 0.3);
  assert.equal(numeroBr('R$ 14,80'), 14.8);
  assert.equal(numeroBr(''), null);
});

test('lê produtos, totais, mercado e horário', () => {
  const nota = lerNota(PAGINA, CHAVE);
  assert.equal(nota.mercado, 'MERCADO EXEMPLO LTDA');
  assert.equal(nota.emitidaEm, '2026-11-11T18:58:10-03:00');
  assert.equal(nota.total, 1036);
  assert.equal(nota.desconto, 6);
  assert.equal(nota.valorPago, 1030);
  assert.equal(nota.itens.length, 3);
  assert.deepEqual(nota.itens[0], { codigo: 'AR000001', nome: 'SAC INST.BIO 60X70', quantidade: 4, unidade: 'UND', valorUnitario: 0.3, valorTotal: 1.2 });
  assert.deepEqual(nota.itens[1], { codigo: 'AR000002', nome: 'BATATA LAVADA', quantidade: 2.965, unidade: 'KG', valorUnitario: 4.99, valorTotal: 14.8 });
  assert.equal(nota.itens[2].nome, 'CAFÉ PILAO 500G');
  assert.equal(nota.itens[2].valorTotal, 1020);
});

test('nunca devolve dados do consumidor', () => {
  const json = JSON.stringify(lerNota(PAGINA, CHAVE));
  assert.equal(json.includes('000.000.000-00'), false);
  assert.equal(json.includes('FULANO'), false);
});

test('página em Windows-1252 também funciona', () => {
  const latin = new Uint8Array([...Buffer.from('<span class="txtTit">CAF', 'latin1'), 0xc9, ...Buffer.from('</span>', 'latin1')]);
  assert.equal(decodificar(latin).includes('CAFÉ'), true);
  assert.equal(decodificar(new TextEncoder().encode('AÇÚCAR')), 'AÇÚCAR');
});

test('página sem produtos é erro', () => {
  assert.throws(() => lerNota('<html>Nota não encontrada</html>', CHAVE), /SEM_ITENS/);
});
