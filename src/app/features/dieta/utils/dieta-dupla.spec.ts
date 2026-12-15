import {
  lerPainelDupla,
  mensagemErroDupla,
  normalizarCodigo,
  progressoDesafioTreinos,
  quemLidera,
  validarApelido,
  validarCodigo,
} from './dieta-dupla';

describe('Dieta — modo casal', () => {
  it('normaliza e valida o código', () => {
    expect(normalizarCodigo(' 8f3a-21c0 ')).toBe('8F3A21C0');
    expect(validarCodigo('8f3a 21c0')).toBeNull();
    expect(validarCodigo('123')).not.toBeNull();
    expect(validarCodigo('ZZZZZZZZ')).not.toBeNull();
  });

  it('lê o painel sem dupla, pendente e ativa', () => {
    expect(lerPainelDupla(null).status).toBe('sem_dupla');
    const pend = lerPainelDupla({ status: 'pendente', codigo: 'ABCD1234', expira: '2026-12-16T10:00:00Z', eu: { apelido: 'Rafa' } });
    expect(pend).toEqual({ status: 'pendente', codigo: 'ABCD1234', expira: '2026-12-16T10:00:00Z', eu: { apelido: 'Rafa' } });

    const ativa = lerPainelDupla({
      status: 'ativa',
      desde: '2026-12-01T00:00:00Z',
      eu: { xp_total: 300, treinos_semana: 2, dias_alimentacao_semana: 4 },
      par: { apelido: 'Ana', compartilha_progresso: true, xp_total: '450', treinos_semana: 3 },
    });
    expect(ativa.status).toBe('ativa');
    if (ativa.status === 'ativa') {
      expect(ativa.par.apelido).toBe('Ana');
      expect(ativa.par.xpTotal).toBe(450);
      // O par não compartilhou alimentação nem peso → ficam nulos
      expect(ativa.par.diasAlimentacaoSemana).toBeNull();
      expect(ativa.par.variacaoPesoSemana).toBeNull();
      expect(ativa.eu.diasAlimentacaoSemana).toBe(4);
    }
  });

  it('respeita quando o par pausa o compartilhamento', () => {
    const p = lerPainelDupla({ status: 'ativa', eu: {}, par: { apelido: 'Ana', compartilha_progresso: false } });
    expect(p.status === 'ativa' && p.par.compartilhaProgresso).toBeFalse();
  });

  it('compara e calcula o desafio semanal', () => {
    expect(quemLidera(3, 2)).toBe('eu');
    expect(quemLidera(1, 2)).toBe('par');
    expect(quemLidera(2, 2)).toBe('empate');
    expect(quemLidera(null, 2)).toBeNull();
    expect(progressoDesafioTreinos(0, 0)).toBe(0);
    expect(progressoDesafioTreinos(3, 0)).toBe(50);
    expect(progressoDesafioTreinos(5, 3)).toBe(100);
    expect(progressoDesafioTreinos(null, 1)).toBe(17);
  });

  it('valida apelido e traduz erros do banco', () => {
    expect(validarApelido('')).toBeNull();
    expect(validarApelido('x'.repeat(31))).not.toBeNull();
    expect(mensagemErroDupla('JA_EM_DUPLA')).toContain('já está em uma dupla');
    expect(mensagemErroDupla('CODIGO_INVALIDO')).toContain('expirado');
    expect(mensagemErroDupla('CODIGO_PROPRIO')).toContain('próprio código');
    expect(mensagemErroDupla('Could not find the function public.dieta_dupla_painel')).toContain('13-dupla.sql');
  });
});
