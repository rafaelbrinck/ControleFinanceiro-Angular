import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { DadosEmpresaService } from '@app/core/services/dados-empresa.service';
import { EmpresaGuard } from './empresa.guard';

/** Serviço falso: cada chamada a carregar() devolve o próximo resultado da fila. */
function servicoFalso(respostas: ('tem' | 'nao-tem' | 'falha')[]) {
  let atual: 'tem' | 'nao-tem' | 'falha' = 'nao-tem';
  const fake = {
    chamadas: 0,
    carregar: async () => {
      atual = respostas[Math.min(fake.chamadas, respostas.length - 1)]!;
      fake.chamadas++;
      return null;
    },
    temEmpresa: () => atual === 'tem',
    falhou: () => atual === 'falha',
  };
  return fake;
}

describe('EmpresaGuard', () => {
  function criar(respostas: ('tem' | 'nao-tem' | 'falha')[]) {
    const fake = servicoFalso(respostas);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: DadosEmpresaService, useValue: fake }],
    });
    return { guard: TestBed.inject(EmpresaGuard), fake };
  }

  it('libera quem tem empresa', async () => {
    const { guard } = criar(['tem']);
    expect(await guard.canActivate()).toBeTrue();
  });

  it('manda para o cadastro só quando o banco confirma que não tem', async () => {
    const { guard } = criar(['nao-tem']);
    const r = await guard.canActivate();
    expect(r instanceof UrlTree).toBeTrue();
    expect(TestBed.inject(Router).serializeUrl(r as UrlTree)).toBe('/perfil?aba=empresa&onboarding=1');
  });

  it('se a consulta falha, tenta de novo e acha a empresa', async () => {
    const { guard, fake } = criar(['falha', 'tem']);
    expect(await guard.canActivate()).toBeTrue();
    expect(fake.chamadas).toBe(2);
  });

  it('falha persistente não manda para o cadastro', async () => {
    const { guard } = criar(['falha', 'falha']);
    expect(await guard.canActivate()).toBeTrue();
  });
});
