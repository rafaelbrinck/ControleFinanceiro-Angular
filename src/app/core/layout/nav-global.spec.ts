import { deveExibirNavGlobal } from './nav-global';

describe('Barra global do app', () => {
  it('não aparece no Hub nem nos módulos (eles têm menu próprio)', () => {
    for (const url of ['/hub', '/negocios', '/negocios/orcamentos/novo', '/contas-casa', '/veiculos/abastecimentos', '/jornada', '/dieta/peso']) {
      expect(deveExibirNavGlobal(url)).withContext(url).toBeFalse();
    }
  });

  it('não aparece antes de saber a tela (abrindo o app) nem no login', () => {
    for (const url of ['', '/', '/login', '/login?volta=/hub', '/redefinir-senha', '/redefinir-senha#access_token=x']) {
      expect(deveExibirNavGlobal(url)).withContext(url).toBeFalse();
    }
  });

  it('ignora filtros, âncoras e barra final', () => {
    expect(deveExibirNavGlobal('/hub?x=1')).toBeFalse();
    expect(deveExibirNavGlobal('/hub/')).toBeFalse();
    expect(deveExibirNavGlobal('/negocios#topo')).toBeFalse();
  });

  it('aparece em telas avulsas, como o Perfil', () => {
    expect(deveExibirNavGlobal('/perfil')).toBeTrue();
    expect(deveExibirNavGlobal('/perfil?aba=empresa&onboarding=1')).toBeTrue();
  });

  it('não confunde nomes parecidos', () => {
    expect(deveExibirNavGlobal('/hubble')).toBeTrue();
    expect(deveExibirNavGlobal('/dietas')).toBeTrue();
  });
});
