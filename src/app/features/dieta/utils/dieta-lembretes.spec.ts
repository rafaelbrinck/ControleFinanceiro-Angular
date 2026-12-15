import { AmbientePush, detectarIos, mensagemErroLembretes, nomeDispositivo, situacaoPush } from './dieta-lembretes';

describe('Dieta — lembretes push', () => {
  const base: AmbientePush = {
    swAtivo: true, temNotification: true, temPushManager: true, ios: false, instalado: false, permissao: 'default',
  };

  it('define a situação do aparelho', () => {
    expect(situacaoPush(base)).toBe('disponivel');
    expect(situacaoPush({ ...base, permissao: 'denied' })).toBe('bloqueado');
    expect(situacaoPush({ ...base, swAtivo: false })).toBe('indisponivel_dev');
    expect(situacaoPush({ ...base, temPushManager: false })).toBe('sem_suporte');
    // iPhone no Safari (não instalado) precisa instalar o app
    expect(situacaoPush({ ...base, ios: true, instalado: false })).toBe('ios_instalar');
    expect(situacaoPush({ ...base, ios: true, instalado: true })).toBe('disponivel');
  });

  it('detecta iPhone/iPad e nomeia o aparelho', () => {
    expect(detectarIos('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'iPhone', 5)).toBeTrue();
    expect(detectarIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBeTrue(); // iPadOS
    expect(detectarIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBeFalse();
    expect(nomeDispositivo('Mozilla/5.0 (Linux; Android 14)')).toBe('Android');
    expect(nomeDispositivo('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)')).toBe('iPhone');
  });

  it('traduz erros', () => {
    expect(mensagemErroLembretes('relation "public.dieta_lembretes_config" does not exist')).toContain('14-lembretes.sql');
    expect(mensagemErroLembretes('Failed to send a request to the Edge Function')).toContain('dieta-lembretes');
    expect(mensagemErroLembretes('NotAllowedError: permission denied')).toContain('negada');
  });
});
