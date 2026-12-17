import { Abastecimento, RelatorioCombustivel, TrechoConsumo } from '@app/shared/models/veiculo';

/** Campos do abastecimento que entram no cálculo de consumo. */
export type AbastecimentoConsumo = Pick<
  Abastecimento,
  'data' | 'odometro' | 'litros' | 'valor_total' | 'completou_tanque'
> & { id?: number };

/** Ordena pelo km; empate: data, depois id (ordem em que foi lançado). */
export function ordenarPorOdometro<T extends AbastecimentoConsumo>(lista: readonly T[]): T[] {
  return [...lista].sort(
    (a, b) => a.odometro - b.odometro || a.data.localeCompare(b.data) || (a.id ?? 0) - (b.id ?? 0),
  );
}

/**
 * Consumo pelo método "tanque cheio → tanque cheio".
 *
 * Entre dois abastecimentos com tanque cheio, o carro gastou exatamente o
 * combustível colocado depois do primeiro: a soma dos litros de todos os
 * abastecimentos seguintes até o próximo tanque cheio (incluindo ele).
 * Abastecimentos antes do primeiro tanque cheio não entram (não se sabe
 * quanto havia no tanque). Trecho com km zero ou negativo é ignorado.
 */
export function calcularTrechosConsumo(lista: readonly AbastecimentoConsumo[]): TrechoConsumo[] {
  const ordenados = ordenarPorOdometro(lista);
  const trechos: TrechoConsumo[] = [];

  let inicio: AbastecimentoConsumo | null = null;
  let litros = 0;
  let valor = 0;

  for (const a of ordenados) {
    if (inicio) {
      litros += Number(a.litros) || 0;
      valor += Number(a.valor_total) || 0;
    }
    if (!a.completou_tanque) continue;

    if (inicio) {
      const km = a.odometro - inicio.odometro;
      if (km > 0 && litros > 0) {
        trechos.push({
          de: inicio.data,
          ate: a.data,
          km,
          litros,
          kmPorLitro: km / litros,
          custoPorKm: valor / km,
        });
      }
    }
    inicio = a;
    litros = 0;
    valor = 0;
  }
  return trechos;
}

/**
 * Relatório de combustível de um período.
 * - Totais (gasto, litros, R$/L médio) usam só os abastecimentos do período.
 * - Consumo usa os trechos que TERMINAM no período; `historico` deve trazer
 *   abastecimentos anteriores suficientes para achar o tanque cheio de início.
 */
export function montarRelatorioCombustivel(
  historico: readonly AbastecimentoConsumo[],
  doPeriodo: readonly AbastecimentoConsumo[],
  inicio: string,
  fim: string,
): RelatorioCombustivel {
  const totalGasto = doPeriodo.reduce((s, a) => s + (Number(a.valor_total) || 0), 0);
  const totalLitros = doPeriodo.reduce((s, a) => s + (Number(a.litros) || 0), 0);

  const trechos = calcularTrechosConsumo(historico).filter((t) => t.ate >= inicio && t.ate <= fim);
  const km = trechos.reduce((s, t) => s + t.km, 0);
  const litros = trechos.reduce((s, t) => s + t.litros, 0);
  const custo = trechos.reduce((s, t) => s + t.custoPorKm * t.km, 0);

  let melhor: TrechoConsumo | null = null;
  let pior: TrechoConsumo | null = null;
  for (const t of trechos) {
    if (!melhor || t.kmPorLitro > melhor.kmPorLitro) melhor = t;
    if (!pior || t.kmPorLitro < pior.kmPorLitro) pior = t;
  }

  return {
    totalGasto,
    totalLitros,
    mediaPrecoLitro: totalLitros > 0 ? totalGasto / totalLitros : 0,
    qtdAbastecimentos: doPeriodo.length,
    consumoMedioKmL: litros > 0 ? km / litros : null,
    custoMedioPorKm: km > 0 ? custo / km : null,
    melhorConsumo: melhor,
    piorConsumo: pior,
    trechos,
    kmPercorridosEstimados: km,
  };
}
