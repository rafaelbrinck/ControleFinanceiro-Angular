import { AguaRegistro, ResumoAgua } from '@app/shared/models/dieta';
import { chaveDiaLocal } from './dieta-datas';

/** Meta usada quando a pessoa não definiu a sua (mesmo valor do banco). */
export const AGUA_META_PADRAO = 2000;
export const AGUA_META_MIN = 500;
export const AGUA_META_MAX = 6000;
export const AGUA_META_PASSO = 250;
export const AGUA_ML_MIN = 50;
export const AGUA_ML_MAX = 2000;

/** Atalhos de registro (1 toque). */
export const ATALHOS_AGUA: readonly { ml: number; rotulo: string; icone: string }[] = [
  { ml: 200, rotulo: 'Copo', icone: 'bi-cup' },
  { ml: 300, rotulo: 'Copo grande', icone: 'bi-cup-straw' },
  { ml: 500, rotulo: 'Garrafa', icone: 'bi-droplet-half' },
];

export function validarMlAgua(ml: number): string | null {
  if (!Number.isInteger(ml) || ml < AGUA_ML_MIN || ml > AGUA_ML_MAX) {
    return `Registre entre ${AGUA_ML_MIN} e ${AGUA_ML_MAX} ml por vez.`;
  }
  return null;
}

export function validarMetaAgua(ml: number): string | null {
  if (!Number.isInteger(ml) || ml < AGUA_META_MIN || ml > AGUA_META_MAX) {
    return `A meta de água deve ficar entre ${formatarLitros(AGUA_META_MIN)} e ${formatarLitros(AGUA_META_MAX)}.`;
  }
  return null;
}

/** 1200 → "1,2 L"; 2000 → "2 L"; 250 → "250 ml". */
export function formatarLitros(ml: number): string {
  if (ml < 1000) return `${Math.round(ml)} ml`;
  return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(ml / 1000)} L`;
}

/** Resumo de hoje a partir dos registros (ignora outros dias e datas futuras). */
export function resumirAguaHoje(
  registros: AguaRegistro[],
  metaPerfil: number | null,
  agora: Date = new Date(),
): ResumoAgua {
  const hoje = chaveDiaLocal(agora);
  const doDia = registros
    .filter((r) => {
      const d = new Date(r.data_registro);
      return chaveDiaLocal(d) === hoje && d.getTime() <= agora.getTime() + 5 * 60 * 1000;
    })
    .sort((a, b) => new Date(b.data_registro).getTime() - new Date(a.data_registro).getTime());
  return {
    registros: doDia,
    totalMl: doDia.reduce((s, r) => s + Math.max(0, Math.trunc(Number(r.ml) || 0)), 0),
    metaMl: metaPerfil ?? AGUA_META_PADRAO,
    metaDefinida: metaPerfil !== null,
  };
}
