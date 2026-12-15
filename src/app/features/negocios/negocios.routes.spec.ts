import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Route, Router, Routes, provideRouter } from '@angular/router';
import { GRUPOS_NEGOCIOS } from './layouts/negocios-nav';
import { NEGOCIOS_FILHAS, NEGOCIOS_LEGADO } from './negocios.routes';

@Component({ selector: 'app-tela-falsa', template: '' })
class TelaFalsaComponent {}

/** Mesmas rotas do app, mas cada tela vira um componente vazio (sem guard nem banco). */
const semTelas = (rs: Routes): Routes =>
  rs.map((r): Route => (r.loadComponent ? { path: r.path, component: TelaFalsaComponent } : r));

/** Telas reais (as que carregam componente), como "/negocios/clientes/:id/editar". */
const telas = NEGOCIOS_FILHAS.filter((r) => r.loadComponent).map((r) => ('/negocios/' + r.path).replace(/\/$/, ''));

/** A URL concreta (com números no lugar dos :parâmetros) cai em alguma tela? */
function existeTela(url: string): boolean {
  const partes = url.split('/');
  return telas.some((t) => {
    const p = t.split('/');
    return p.length === partes.length && p.every((s, i) => s.startsWith(':') || s === partes[i]);
  });
}

/** Troca cada :parâmetro por 7 (simula um id). */
const concreto = (caminho: string) => caminho.replace(/:[a-z]+/g, '7');

describe('Negócios — endereços', () => {
  it('não repete endereço', () => {
    const caminhos = NEGOCIOS_FILHAS.map((r) => r.path);
    expect(new Set(caminhos).size).toBe(caminhos.length);
  });

  it('todo endereço antigo dentro de /negocios leva a uma tela que existe', () => {
    const antigos = NEGOCIOS_FILHAS.filter((r) => typeof r.redirectTo === 'string');
    expect(antigos.length).toBeGreaterThan(5);
    for (const r of antigos) {
      expect(existeTela(concreto('/negocios/' + r.redirectTo))).withContext(r.path!).toBeTrue();
    }
  });

  it('todo endereço de antes do módulo leva a uma tela que existe', () => {
    for (const r of NEGOCIOS_LEGADO) {
      const destino = concreto(r.redirectTo as string);
      expect(destino === '/negocios' || existeTela(destino)).withContext(r.path!).toBeTrue();
    }
  });

  it('redirecionamento com id não perde o id', () => {
    for (const r of [...NEGOCIOS_FILHAS, ...NEGOCIOS_LEGADO].filter((x) => x.redirectTo && x.path?.includes(':id'))) {
      expect(r.redirectTo as string).withContext(r.path!).toContain(':id');
    }
  });

  it('todo item do menu aponta para uma tela que existe', () => {
    for (const l of GRUPOS_NEGOCIOS.flatMap((g) => g.links)) {
      expect(l.path === '/negocios' || existeTela(l.path)).withContext(l.label).toBeTrue();
    }
  });

  describe('no roteador de verdade', () => {
    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            { path: 'negocios', component: TelaFalsaComponent, children: semTelas(NEGOCIOS_FILHAS) },
            ...NEGOCIOS_LEGADO,
          ]),
        ],
      });
    });

    const casos: [string, string][] = [
      ['/negocios/lista-orcamentos', '/negocios/orcamentos'],
      ['/negocios/orcamento', '/negocios/orcamentos/novo'],
      ['/negocios/recibo/42', '/negocios/orcamentos/42/recibo'],
      ['/negocios/form-cliente/42', '/negocios/clientes/42/editar'],
      ['/negocios/form-produto', '/negocios/produtos/novo'],
      ['/negocios/edit/42', '/negocios/extrato/42/editar'],
      ['/negocios/transacoes', '/negocios/extrato'],
      ['/negocios/form-categoria', '/negocios/categorias'],
      ['/recibo/42', '/negocios/orcamentos/42/recibo'],
      ['/financeiro/edit/42', '/negocios/extrato/42/editar'],
      ['/form-produto/42', '/negocios/produtos/42/editar'],
      ['/clientes', '/negocios/clientes'],
      ['/inicio', '/negocios'],
      ['/negocios/orcamentos/42/recibo', '/negocios/orcamentos/42/recibo'],
    ];
    for (const [de, para] of casos) {
      it(`${de} → ${para}`, async () => {
        const router = TestBed.inject(Router);
        await router.navigateByUrl(de);
        expect(router.url).toBe(para);
      });
    }

    it('mantém o ?filtro ao redirecionar', async () => {
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/negocios/lista-orcamentos?status=Aberto');
      expect(router.url).toBe('/negocios/orcamentos?status=Aberto');
    });
  });
});
