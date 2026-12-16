import {
  ContaBase,
  ContaFormulario,
  adicionarMeses,
  agruparContas,
  diaMes,
  diasEntre,
  formatarValorCampo,
  hojeIso,
  montarContas,
  nomeDoMembro,
  resumoMes,
  rotuloVencimento,
  situacaoConta,
  validarConta,
  valorDosDigitos,
  vencimentoPadrao,
} from './casa-contas';

const HOJE = '2026-12-15';
let seq = 0;
const conta = (data: string, valor: number, pago = false, descricao = 'Conta'): ContaBase => ({
  id: ++seq, valor, data_vencimento: data, pago, descricao,
});

const form = (p: Partial<ContaFormulario> = {}): ContaFormulario => ({
  descricao: 'Luz', valor: 150, vencimento: '2026-12-10', idCategoria: 1, tipo: 'unica', parcelas: 2, pago: false, pagoPor: null, ...p,
});

describe('Casa — contas do mês', () => {
  it('hoje em AAAA-MM-DD local', () => {
    expect(hojeIso(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('situação da conta', () => {
    expect(situacaoConta(conta('2026-12-01', 1, true), HOJE)).toBe('paga');
    expect(situacaoConta(conta('2026-12-14', 1), HOJE)).toBe('vencida');
    expect(situacaoConta(conta('2026-12-15', 1), HOJE)).toBe('hoje');
    expect(situacaoConta(conta('2026-12-16', 1), HOJE)).toBe('a_vencer');
  });

  it('rótulo do vencimento', () => {
    expect(rotuloVencimento(conta('2026-12-15', 1), HOJE)).toBe('vence hoje');
    expect(rotuloVencimento(conta('2026-12-16', 1), HOJE)).toBe('vence amanhã');
    expect(rotuloVencimento(conta('2026-12-20', 1), HOJE)).toBe('vence 20/12');
    expect(rotuloVencimento(conta('2026-12-14', 1), HOJE)).toBe('venceu ontem');
    expect(rotuloVencimento(conta('2026-12-10', 1), HOJE)).toBe('venceu há 5 dias');
    expect(rotuloVencimento(conta('2026-12-10', 1, true), HOJE)).toBe('venceu 10/12');
  });

  it('dias entre datas e dd/mm (inclusive virada de ano)', () => {
    expect(diasEntre('2026-12-31', '2027-01-01')).toBe(1);
    expect(diaMes('2026-03-01')).toBe('01/03');
    expect(diaMes('')).toBe('—');
  });

  it('agrupa: vencidas → a vencer (com hoje) → pagas, por data', () => {
    const g = agruparContas(
      [conta('2026-12-20', 1), conta('2026-12-15', 1), conta('2026-12-03', 1), conta('2026-12-01', 1), conta('2026-12-05', 1, true)],
      HOJE,
    );
    expect(g.vencidas.map((c) => c.data_vencimento)).toEqual(['2026-12-01', '2026-12-03']);
    expect(g.aVencer.map((c) => c.data_vencimento)).toEqual(['2026-12-15', '2026-12-20']);
    expect(g.pagas.length).toBe(1);
  });

  it('resumo do mês com parte de cada um', () => {
    const r = resumoMes([conta('2026-12-01', 100.1, true), conta('2026-12-02', 50.2), conta('2026-12-30', 49.7)], 2, HOJE);
    expect(r).toEqual({
      total: 200, pago: 100.1, falta: 99.9, vencido: 50.2, qtdVencidas: 1, qtdContas: 3, qtdPagas: 1, porPessoa: 100, pctPago: 50,
    });
    expect(resumoMes([], 0, HOJE).porPessoa).toBeNull();
    expect(resumoMes([], 2, HOJE).pctPago).toBe(0);
  });
});

describe('Casa — formulário de conta', () => {
  it('máscara de dinheiro', () => {
    expect(valorDosDigitos('12345')).toBe(123.45);
    expect(valorDosDigitos('R$ 1.234,56')).toBe(1234.56);
    expect(valorDosDigitos('')).toBe(0);
    expect(formatarValorCampo(1234.5)).toBe('1.234,50');
    expect(formatarValorCampo(0)).toBe('');
  });

  it('soma meses sem estourar o fim do mês', () => {
    expect(adicionarMeses('2026-01-31', 1)).toBe('2026-02-28');
    expect(adicionarMeses('2026-11-15', 2)).toBe('2027-01-15');
  });

  it('vencimento padrão', () => {
    const agora = new Date(2026, 11, 15);
    expect(vencimentoPadrao({ ano: 2026, mes: 11 }, agora)).toBe('2026-12-15');
    expect(vencimentoPadrao({ ano: 2027, mes: 1 }, agora)).toBe('2027-02-01');
  });

  it('valida campos na ordem em que aparecem', () => {
    expect(validarConta(form({ valor: 0 }), false)).toContain('valor');
    expect(validarConta(form({ valor: 0, tipo: 'parcelada' }), false)).toContain('parcela');
    expect(validarConta(form({ descricao: ' ' }), false)).toContain('nome');
    expect(validarConta(form({ descricao: 'x'.repeat(81) }), false)).toContain('80');
    expect(validarConta(form({ vencimento: '' }), false)).toContain('vencimento');
    expect(validarConta(form({ idCategoria: null }), false)).toContain('categoria');
    expect(validarConta(form({ tipo: 'parcelada', parcelas: 1 }), false)).toContain('Parcelas');
    expect(validarConta(form({ tipo: 'parcelada', parcelas: 1 }), true)).toBeNull();
    expect(validarConta(form({ pago: true }), false)).toContain('quem pagou');
    expect(validarConta(form(), false)).toBeNull();
  });

  it('monta conta única e fixa', () => {
    const base = { idFamilia: 7, idCriador: 3 };
    const [u] = montarContas(form({ pago: true, pagoPor: 3 }), base, () => 'g');
    expect(u).toEqual(jasmine.objectContaining({ descricao: 'Luz', is_fixa: false, pago: true, pago_por: 3, id_grupo_parcelamento: null, id_familia: 7, id_criador: 3 }));
    expect(montarContas(form({ tipo: 'fixa' }), base, () => 'g')[0].is_fixa).toBeTrue();
  });

  it('monta parcelas: nome (i/N), mês a mês, só a 1ª paga', () => {
    const p = montarContas(form({ tipo: 'parcelada', parcelas: 3, vencimento: '2026-12-31', pago: true, pagoPor: 2 }), { idFamilia: 1, idCriador: 1 }, () => 'grupo-1');
    expect(p.map((c) => c.descricao)).toEqual(['Luz (1/3)', 'Luz (2/3)', 'Luz (3/3)']);
    expect(p.map((c) => c.data_vencimento)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28']);
    expect(p.map((c) => c.pago)).toEqual([true, false, false]);
    expect(p.map((c) => c.pago_por)).toEqual([2, null, null]);
    expect(new Set(p.map((c) => c.id_grupo_parcelamento))).toEqual(new Set(['grupo-1']));
  });

  it('nome do membro', () => {
    expect(nomeDoMembro({ usuario: { nome: ' Ana ', username: 'ana' } })).toBe('Ana');
    expect(nomeDoMembro({ usuario: { nome: '', username: 'bia' } })).toBe('bia');
    expect(nomeDoMembro(null)).toBe('Sem nome');
  });
});
