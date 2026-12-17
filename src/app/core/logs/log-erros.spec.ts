import {
  CHAVE_FILA_LOG,
  JANELA_REPETICAO_MS,
  LIMITES_LOG,
  MAX_FILA_LOG,
  RegistradorErros,
  RegistroErro,
  ResultadoEnvio,
  ehErroPermanente,
  extrairErro,
  limparTexto,
  montarRegistro,
} from './log-erros';

const CTX = { tela: '/dieta/alimentacao?x=1', aparelho: 'Mozilla/5.0 (Android)' };

class ArmazenamentoFalso {
  dados = new Map<string, string>();
  getItem(k: string): string | null {
    return this.dados.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.dados.set(k, v);
  }
}

describe('log-erros · regras', () => {
  it('extrai mensagem e código de erro do Supabase, sem usar details', () => {
    const r = extrairErro({
      message: 'new row violates check constraint "dieta_xp_origem_check"',
      code: '23514',
      details: 'Failing row contains (1, arroz, 300)',
      hint: null,
    });
    expect(r.codigo).toBe('23514');
    expect(r.mensagem).toContain('dieta_xp_origem_check');
    expect(r.mensagem).not.toContain('arroz');
  });

  it('extrai de Error, texto e vazio', () => {
    expect(extrairErro(new TypeError('Failed to fetch')).mensagem).toBe('TypeError: Failed to fetch');
    expect(extrairErro(new Error('falhou')).mensagem).toBe('falhou');
    expect(extrairErro('  texto ').mensagem).toBe('texto');
    expect(extrairErro(undefined).mensagem).toBe('Sem detalhes');
    expect(extrairErro({}).mensagem).toBe('Erro sem mensagem');
  });

  it('inclui a dica do banco quando existe', () => {
    expect(extrairErro({ message: 'x', hint: 'rode o SQL' }).mensagem).toBe('x (dica: rode o SQL)');
  });

  it('mascara e-mail, CPF, CNPJ, token e valor digitado', () => {
    const t = limparTexto(
      'a@b.com 123.456.789-09 12345678909 12.345.678/0001-90 eyJabc.def.ghi invalid input syntax for type numeric: "12abc"',
    );
    expect(t).toBe('[email] [cpf] [cpf] [cnpj] [token] invalid input syntax for type numeric: "…"');
  });

  it('monta o registro cortando nos limites da tabela e sem query na tela', () => {
    const r = montarRegistro('dieta', 'Erro ao registrar alimento:', 'x'.repeat(5000), CTX, new Date('2026-12-16T10:00:00Z'));
    expect(r.acao).toBe('Erro ao registrar alimento');
    expect(r.mensagem.length).toBe(LIMITES_LOG.mensagem);
    expect(r.tela).toBe('/dieta/alimentacao');
    expect(r.ocorrido_em).toBe('2026-12-16T10:00:00.000Z');
  });

  it('erro com código do banco é permanente; falha de rede não', () => {
    expect(ehErroPermanente({ code: '42P01' })).toBeTrue();
    expect(ehErroPermanente({ code: '' })).toBeFalse();
    expect(ehErroPermanente({})).toBeFalse();
    expect(ehErroPermanente(null)).toBeFalse();
  });
});

describe('log-erros · RegistradorErros', () => {
  let agora: number;
  let enviados: RegistroErro[][];
  let resposta: ResultadoEnvio;
  let armazenamento: ArmazenamentoFalso;

  const criar = () =>
    new RegistradorErros(
      async (regs) => {
        enviados.push(regs);
        return resposta;
      },
      armazenamento,
      () => CTX,
      () => agora,
    );

  beforeEach(() => {
    agora = 1_000_000;
    enviados = [];
    resposta = { ok: true };
    armazenamento = new ArmazenamentoFalso();
  });

  it('envia e esvazia a fila', async () => {
    const reg = criar();
    reg.registrar('casa', 'Erro ao criar conta', 'falhou');
    await reg.descarregar();
    expect(enviados.length).toBe(1);
    expect(enviados[0][0].modulo).toBe('casa');
    expect(reg.pendentes()).toBe(0);
  });

  it('ignora o mesmo erro repetido dentro de 1 minuto', async () => {
    const reg = criar();
    expect(reg.registrar('dieta', 'a', 'x')).toBeTrue();
    expect(reg.registrar('dieta', 'a', 'x')).toBeFalse();
    agora += JANELA_REPETICAO_MS;
    expect(reg.registrar('dieta', 'a', 'x')).toBeTrue();
  });

  it('sem internet mantém na fila (no aparelho) e envia depois', async () => {
    resposta = { ok: false, permanente: false };
    const reg = criar();
    reg.registrar('dieta', 'a', '1');
    reg.registrar('dieta', 'b', '2');
    await reg.descarregar();
    expect(reg.pendentes()).toBe(2);
    expect(armazenamento.getItem(CHAVE_FILA_LOG)).toContain('"acao":"b"');

    // App reaberto: outra instância lê a fila guardada.
    resposta = { ok: true };
    const depois = criar();
    await depois.descarregar();
    expect(depois.pendentes()).toBe(0);
    expect(enviados.at(-1)!.length).toBe(2);
  });

  it('descarta quando o banco recusa de vez (ex.: SQL não rodado)', async () => {
    resposta = { ok: false, permanente: true };
    const reg = criar();
    reg.registrar('dieta', 'a', '1');
    await reg.descarregar();
    expect(reg.pendentes()).toBe(0);
  });

  it('guarda no máximo 20 erros, ficando com os mais novos', async () => {
    resposta = { ok: false, permanente: false };
    const reg = criar();
    for (let i = 0; i < MAX_FILA_LOG + 5; i++) reg.registrar('dieta', `acao ${i}`, 'x');
    await reg.descarregar();
    expect(reg.pendentes()).toBe(MAX_FILA_LOG);
    expect(armazenamento.getItem(CHAVE_FILA_LOG)).toContain('acao 24');
    expect(armazenamento.getItem(CHAVE_FILA_LOG)).not.toContain('"acao 0"');
  });

  it('nunca lança erro, mesmo se o envio quebrar', async () => {
    const reg = new RegistradorErros(
      async () => {
        throw new Error('rede');
      },
      null,
      () => CTX,
      () => agora,
    );
    expect(() => reg.registrar('dieta', 'a', 'x')).not.toThrow();
    await reg.descarregar();
    expect(reg.pendentes()).toBe(1);
  });
});
