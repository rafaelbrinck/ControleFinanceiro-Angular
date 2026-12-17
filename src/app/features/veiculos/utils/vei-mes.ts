/** Mês de referência das telas de Veículos. */
export interface MesRef {
  ano: number;
  /** 0 = janeiro (como o Date do JavaScript). */
  mes: number;
}

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export function mesAtual(agora = new Date()): MesRef {
  return { ano: agora.getFullYear(), mes: agora.getMonth() };
}

export function somarMes(ref: MesRef, delta: number): MesRef {
  const d = new Date(ref.ano, ref.mes + delta, 1);
  return { ano: d.getFullYear(), mes: d.getMonth() };
}

export function rotuloMes(ref: MesRef): string {
  return `${MESES[ref.mes]} de ${ref.ano}`;
}

export function mesmoMes(a: MesRef, b: MesRef): boolean {
  return a.ano === b.ano && a.mes === b.mes;
}

/** O serviço de contas usa mês de 1 a 12. */
export function mesDoServico(ref: MesRef): { mes: number; ano: number } {
  return { mes: ref.mes + 1, ano: ref.ano };
}

/**
 * "AAAA-MM-DD" do banco como dia LOCAL. O `new Date("AAAA-MM-DD")` padrão lê
 * como UTC e, no Brasil, a conta do dia 1 cairia no mês anterior.
 */
export function dataLocal(valor: string | null | undefined): Date | null {
  if (!valor) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatarReais(valor: number): string {
  return (Number(valor) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
