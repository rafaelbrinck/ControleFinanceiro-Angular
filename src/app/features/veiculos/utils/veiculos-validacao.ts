/**
 * Validação dos lançamentos de Veículos (abastecimento e manutenção).
 * Regras puras: o serviço busca os "marcos" (data + km de tudo que já foi
 * lançado no veículo) e a tela decide o que bloqueia e o que só avisa.
 */

export type TipoMarco = 'abastecimento' | 'manutencao';

/** Data e km de um registro já salvo. */
export interface MarcoOdometro {
  data: string;
  odometro: number;
  tipo: TipoMarco;
  /** Id do registro (para tirar ele mesmo da conta ao editar). */
  id?: number;
}

/** Marcos sem o próprio registro que está sendo editado. */
export function semORegistro(
  marcos: readonly MarcoOdometro[],
  tipo: TipoMarco,
  id: number | null | undefined,
): MarcoOdometro[] {
  return id == null ? [...marcos] : marcos.filter((m) => !(m.tipo === tipo && m.id === id));
}

export interface NovoRegistro {
  tipo: TipoMarco;
  data: string;
  odometro: number | null;
  /** Só para abastecimento. */
  valorLitro?: number | null;
}

export interface ResultadoValidacao {
  /** Impedem salvar. */
  erros: string[];
  /** Salvam só depois da pessoa confirmar. */
  avisos: string[];
}

export const PRECO_LITRO_MIN = 2;
export const PRECO_LITRO_MAX = 15;
/** Mais que isso desde o registro anterior merece uma conferida no km. */
export const SALTO_KM_AVISO = 2000;

/** "AAAA-MM-DD" do dia LOCAL (não UTC). */
export function hojeISO(agora = new Date()): string {
  const m = String(agora.getMonth() + 1).padStart(2, '0');
  const d = String(agora.getDate()).padStart(2, '0');
  return `${agora.getFullYear()}-${m}-${d}`;
}

export function formatarDataBR(data: string): string {
  const v = String(data || '').slice(0, 10);
  return v.length === 10 ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : data;
}

export function formatarKm(km: number): string {
  return `${Math.round(km).toLocaleString('pt-BR')} km`;
}

/** Último registro com data ANTERIOR (empate na data: o de maior km). */
export function registroAnterior(marcos: readonly MarcoOdometro[], data: string): MarcoOdometro | null {
  let achado: MarcoOdometro | null = null;
  for (const m of marcos) {
    if (m.data >= data) continue;
    if (!achado || m.data > achado.data || (m.data === achado.data && m.odometro > achado.odometro)) achado = m;
  }
  return achado;
}

/** Primeiro registro com data POSTERIOR (empate na data: o de menor km). */
export function registroPosterior(marcos: readonly MarcoOdometro[], data: string): MarcoOdometro | null {
  let achado: MarcoOdometro | null = null;
  for (const m of marcos) {
    if (m.data <= data) continue;
    if (!achado || m.data < achado.data || (m.data === achado.data && m.odometro < achado.odometro)) achado = m;
  }
  return achado;
}

/** Maior km já registrado (ou null se não há registros). */
export function maiorOdometro(marcos: readonly MarcoOdometro[]): number | null {
  return marcos.length ? Math.max(...marcos.map((m) => m.odometro)) : null;
}

/** Último registro lançado (data mais recente; empate: maior km). */
export function ultimoRegistro(marcos: readonly MarcoOdometro[]): MarcoOdometro | null {
  return registroAnterior(marcos, '9999-12-31');
}

/**
 * Confere data, km e preço de um lançamento novo.
 * O km precisa caber entre o registro de antes e o de depois (por data), o que
 * permite lançar um abastecimento esquecido de dias atrás.
 */
export function validarRegistro(
  novo: NovoRegistro,
  marcos: readonly MarcoOdometro[],
  hoje: string,
): ResultadoValidacao {
  const erros: string[] = [];
  const avisos: string[] = [];

  if (!novo.data) erros.push('Informe a data.');
  else if (novo.data > hoje) erros.push('A data não pode ser depois de hoje.');

  const km = novo.odometro;
  if (km == null || !Number.isFinite(km) || km <= 0) {
    erros.push('Informe o km que aparece no painel.');
    return { erros, avisos };
  }
  if (!Number.isInteger(km)) erros.push('O km precisa ser um número inteiro.');
  if (!novo.data) return { erros, avisos };

  const antes = registroAnterior(marcos, novo.data);
  const depois = registroPosterior(marcos, novo.data);

  if (antes && km < antes.odometro) {
    erros.push(
      `Em ${formatarDataBR(antes.data)} o veículo já estava com ${formatarKm(antes.odometro)}. ` +
        'O km deste registro não pode ser menor.',
    );
  }
  if (depois && km > depois.odometro) {
    erros.push(
      `Em ${formatarDataBR(depois.data)} o veículo estava com ${formatarKm(depois.odometro)}. ` +
        'Para uma data anterior a essa, o km precisa ser menor ou igual.',
    );
  }

  if (novo.tipo === 'abastecimento' && marcos.some((m) => m.tipo === 'abastecimento' && m.odometro === km)) {
    avisos.push(`Já existe um abastecimento com ${formatarKm(km)}. Se for repetido, ele não entra no consumo.`);
  }

  if (antes && km - antes.odometro > SALTO_KM_AVISO) {
    avisos.push(
      `São ${formatarKm(km - antes.odometro)} desde o registro de ${formatarDataBR(antes.data)}. Confira se o km está certo.`,
    );
  }

  const preco = novo.valorLitro;
  if (novo.tipo === 'abastecimento' && preco != null && preco > 0 && (preco < PRECO_LITRO_MIN || preco > PRECO_LITRO_MAX)) {
    avisos.push(
      `${preco.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} por litro parece fora do normal. Confira se digitou certo.`,
    );
  }

  return { erros, avisos };
}
