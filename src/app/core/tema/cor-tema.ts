/**
 * Lê uma cor de tema (core/tema/temas.css) para usar em código, como nos gráficos,
 * que não entendem var(--...). Sem navegador ou sem a variável, devolve o padrão.
 */
export function corDoTema(variavel: string, padrao: string): string {
  if (typeof document === 'undefined' || typeof getComputedStyle === 'undefined') return padrao;
  const valor = getComputedStyle(document.documentElement).getPropertyValue(variavel).trim();
  return valor || padrao;
}

/** A mesma cor com transparência, a partir da variável "-rgb" ("r, g, b"). */
export function corDoTemaComAlfa(variavelRgb: string, padraoRgb: string, alfa: number): string {
  return `rgba(${corDoTema(variavelRgb, padraoRgb)}, ${alfa})`;
}
