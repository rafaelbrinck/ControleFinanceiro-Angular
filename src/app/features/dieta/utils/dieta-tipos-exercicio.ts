/**
 * Catálogo inicial de tipos de exercício (sem tabela no banco nesta etapa).
 * O valor salvo em `Exercicio.tipo_exercicio` é o próprio rótulo, então
 * registros antigos com outros textos continuam válidos e exibíveis.
 * Para incluir um tipo, basta acrescentar uma entrada aqui.
 */
export interface TipoExercicio {
  rotulo: string;
  icone: string;
}

export const TIPO_OUTRO = 'Outro';

export const TIPOS_EXERCICIO: readonly TipoExercicio[] = [
  { rotulo: 'Musculação', icone: 'bi-heart-pulse' },
  { rotulo: 'Caminhada', icone: 'bi-person-walking' },
  { rotulo: 'Corrida', icone: 'bi-lightning-charge' },
  { rotulo: 'Bicicleta', icone: 'bi-bicycle' },
  { rotulo: 'Natação', icone: 'bi-water' },
  { rotulo: 'Funcional', icone: 'bi-fire' },
  { rotulo: 'Alongamento', icone: 'bi-flower1' },
  { rotulo: TIPO_OUTRO, icone: 'bi-three-dots' },
];

/** Tamanho máximo aceito para o tipo (texto livre em "Outro"). */
export const TIPO_MAX = 50;

const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** Tipo do catálogo equivalente ao texto salvo (ignora acentos/maiúsculas), ou null. */
export function encontrarTipo(texto: string | null | undefined): TipoExercicio | null {
  const n = normalizar(texto ?? '');
  if (!n) return null;
  return TIPOS_EXERCICIO.find((t) => normalizar(t.rotulo) === n) ?? null;
}

/** Ícone para exibição de qualquer texto de tipo (catálogo ou livre). */
export function iconeTipo(texto: string | null | undefined): string {
  return encontrarTipo(texto)?.icone ?? 'bi-activity';
}
