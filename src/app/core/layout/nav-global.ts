/**
 * Telas com menu próprio: o Hub e cada módulo têm seu próprio cabeçalho e
 * barra de abas, então a barra global do app não aparece nelas.
 */
const COM_MENU_PROPRIO = ['/hub', '/negocios', '/contas-casa', '/veiculos', '/jornada', '/dieta'] as const;

/** Telas de acesso (sem login): nunca mostram a barra global. */
const SEM_BARRA = ['/login', '/redefinir-senha'] as const;

/**
 * A barra global (topo + abas do celular) só aparece em telas avulsas,
 * como o Perfil. Na dúvida (URL vazia, raiz, login), não aparece.
 */
export function deveExibirNavGlobal(url: string): boolean {
  const caminho = url.split(/[?#]/)[0]!.replace(/\/+$/, '');
  if (!caminho || SEM_BARRA.some((p) => caminho === p || caminho.startsWith(`${p}/`))) return false;
  return !COM_MENU_PROPRIO.some((p) => caminho === p || caminho.startsWith(`${p}/`));
}
