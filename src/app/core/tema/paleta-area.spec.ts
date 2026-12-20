import {
  AREAS_TEMA,
  CONTRASTE_BOTAO,
  CONTRASTE_TEXTO,
  COR_PADRAO,
  PALETA_SUGERIDA,
  contrasteComBranco,
  garantirContraste,
  gerarTons,
  lerEscolhas,
  normalizarHex,
  variaveisDaArea,
} from './paleta-area';

describe('paleta-area', () => {
  it('normaliza cores hex e recusa valores inválidos', () => {
    expect(normalizarHex('#ABC')).toBe('#aabbcc');
    expect(normalizarHex(' 4F46E5 ')).toBe('#4f46e5');
    expect(normalizarHex('red')).toBeNull();
    expect(normalizarHex('#12345')).toBeNull();
    expect(normalizarHex('url(x)')).toBeNull();
    expect(normalizarHex(123)).toBeNull();
  });

  it('calcula o contraste com o branco', () => {
    expect(contrasteComBranco('#000000')).toBeCloseTo(21, 0);
    expect(contrasteComBranco('#ffffff')).toBeCloseTo(1, 5);
  });

  it('todas as cores sugeridas já têm contraste para texto branco', () => {
    for (const p of PALETA_SUGERIDA) {
      expect(contrasteComBranco(p.cor)).withContext(p.nome).toBeGreaterThanOrEqual(CONTRASTE_BOTAO);
      expect(gerarTons(p.cor).base).withContext(p.nome).toBe(p.cor);
    }
  });

  it('as cores padrão das áreas estão na paleta', () => {
    for (const area of AREAS_TEMA) {
      expect(PALETA_SUGERIDA.some((p) => p.cor === COR_PADRAO[area])).withContext(area).toBeTrue();
    }
  });

  it('escurece uma cor clara demais (amarelo) até o texto branco ficar legível', () => {
    const tons = gerarTons('#fde047');
    expect(tons.base).not.toBe('#fde047');
    expect(contrasteComBranco(tons.base)).toBeGreaterThanOrEqual(CONTRASTE_BOTAO);
    expect(contrasteComBranco(tons.forte)).toBeGreaterThanOrEqual(CONTRASTE_TEXTO);
    expect(contrasteComBranco(tons.escuro)).toBeGreaterThanOrEqual(7);
  });

  it('até o branco puro vira uma cor utilizável', () => {
    expect(contrasteComBranco(garantirContraste('#ffffff', CONTRASTE_BOTAO))).toBeGreaterThanOrEqual(CONTRASTE_BOTAO);
  });

  it('gera tons do mais claro ao mais escuro', () => {
    const t = gerarTons('#4f46e5');
    const ordem = [t.fundo, t.suave, t.borda, t.claro, t.base, t.forte, t.escuro].map(contrasteComBranco);
    for (let i = 1; i < ordem.length; i++) expect(ordem[i]).toBeGreaterThan(ordem[i - 1]);
    expect(t.rgb).toBe('79, 70, 229');
    expect(contrasteComBranco(t.segunda)).toBeGreaterThanOrEqual(CONTRASTE_BOTAO);
  });

  it('dá os nomes das variáveis usadas em temas.css', () => {
    const nomes = variaveisDaArea('casa', gerarTons('#db2777')).map(([n]) => n);
    expect(nomes).toEqual([
      '--tema-casa-fundo', '--tema-casa-suave', '--tema-casa-borda', '--tema-casa-claro', '--tema-casa-2',
      '--tema-casa', '--tema-casa-forte', '--tema-casa-escuro', '--tema-casa-rgb',
    ]);
  });

  it('lê só áreas conhecidas e cores válidas, ignorando a cor padrão', () => {
    expect(lerEscolhas(null)).toEqual({});
    expect(lerEscolhas('x')).toEqual({});
    expect(
      lerEscolhas({ negocios: '#0D9488', casa: '#db2777', dieta: 'javascript:1', outra: '#000000' }),
    ).toEqual({ negocios: '#0d9488' });
  });
});
