import { ehErroDeVersaoAntiga } from './atualizacao-app.service';

describe('Atualização do app — erro de versão antiga', () => {
  it('reconhece falhas de carregar arquivo de versão anterior', () => {
    expect(ehErroDeVersaoAntiga(new TypeError('Failed to fetch dynamically imported module: https://x/chunk-ABC.js'))).toBeTrue();
    expect(ehErroDeVersaoAntiga(new TypeError('Importing a module script failed.'))).toBeTrue();
    expect(ehErroDeVersaoAntiga('error loading dynamically imported module')).toBeTrue();
    const e = new Error('Loading chunk 12 failed');
    e.name = 'ChunkLoadError';
    expect(ehErroDeVersaoAntiga(e)).toBeTrue();
  });

  it('ignora outros erros', () => {
    expect(ehErroDeVersaoAntiga(new Error('Cannot match any routes'))).toBeFalse();
    expect(ehErroDeVersaoAntiga(null)).toBeFalse();
  });
});
