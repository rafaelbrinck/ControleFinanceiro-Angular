/** Textos dos cards do Hub calculados a partir dos dados de cada módulo (funções puras, testadas). */

export interface RegistroPonto {
  created_at?: string;
  tipo?: 'Entrada' | 'Saida' | string;
}

const doisDigitos = (n: number) => String(n).padStart(2, '0');
const hora = (d: Date) => `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
const mesmoDia = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function formatarDuracaoCurta(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m}min`;
  return m ? `${h}h${doisDigitos(m)}` : `${h}h`;
}

/** Situação do ponto hoje: em jornada, horas trabalhadas ou nada registrado. */
export function resumoJornada(registros: RegistroPonto[], agora: Date = new Date()): string {
  const hoje = registros
    .filter((r) => r.created_at && mesmoDia(new Date(r.created_at), agora))
    .sort((a, b) => new Date(a.created_at!).getTime() - new Date(b.created_at!).getTime());
  if (!hoje.length) return 'Nenhum ponto registrado hoje';

  let total = 0;
  let aberta: Date | null = null;
  for (const r of hoje) {
    const t = new Date(r.created_at!);
    if (r.tipo === 'Entrada') {
      if (!aberta) aberta = t;
    } else if (aberta) {
      total += t.getTime() - aberta.getTime();
      aberta = null;
    }
  }
  if (aberta) {
    const ate = total + (agora.getTime() - aberta.getTime());
    return `Em jornada desde ${hora(aberta)} · ${formatarDuracaoCurta(ate)} hoje`;
  }
  return `${formatarDuracaoCurta(total)} trabalhadas hoje`;
}

export interface ContaResumo {
  valor: number | string | null;
  pago?: boolean | null;
}

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Contas do mês: quantas faltam pagar e quanto. */
export function resumoContas(contas: ContaResumo[]): string {
  if (!contas.length) return 'Nenhuma conta neste mês';
  const abertas = contas.filter((c) => !c.pago);
  if (!abertas.length) return 'Tudo pago este mês';
  const total = abertas.reduce((s, c) => s + (Number(c.valor) || 0), 0);
  const n = abertas.length;
  return `${n} ${n === 1 ? 'conta a pagar' : 'contas a pagar'} · ${moeda.format(total)}`;
}

export function resumoVeiculos(nomes: string[]): string {
  if (!nomes.length) return 'Nenhum veículo cadastrado';
  if (nomes.length === 1) return nomes[0]!;
  return `${nomes.length} veículos · ${nomes[0]} e mais ${nomes.length - 1}`;
}

export function resumoDieta(nivel: number | null, nomeNivel: string | null, xpSemana: number): string {
  const base = nivel ? `Nível ${nivel}${nomeNivel ? ` · ${nomeNivel}` : ''}` : 'Comece sua evolução';
  return xpSemana > 0 ? `${base} · +${xpSemana} XP na semana` : base;
}

export function saudacaoPorHora(agora: Date = new Date()): string {
  const h = agora.getHours();
  if (h < 5) return 'Boa noite';
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}
