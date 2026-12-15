/**
 * Regras de XP — apenas para EXIBIÇÃO. O cálculo oficial fica no banco
 * (database/dieta/07b-xp.sql, 07c-conquistas.sql, 10-alimentacao-xp.sql e 11-agua.sql); se mudar lá, atualize aqui.
 */
export const REGRAS_XP: readonly { icone: string; titulo: string; detalhe: string }[] = [
  { icone: 'bi-speedometer', titulo: '+10 XP por pesagem', detalhe: 'Conta 1 pesagem por dia.' },
  {
    icone: 'bi-lightning-charge',
    titulo: '+20 XP por treino',
    detalhe: 'Mais 1 XP a cada 5 min (até 2h). Contam 2 treinos por dia.',
  },
  {
    icone: 'bi-egg-fried',
    titulo: '+3 XP por refeição registrada',
    detalhe: 'Cada refeição do dia conta uma vez (até 15 XP por dia).',
  },
  {
    icone: 'bi-check2-circle',
    titulo: '+15 XP por dia dentro da meta de calorias',
    detalhe: 'Dia encerrado com 3+ refeições e calorias a até 10% da meta.',
  },
  {
    icone: 'bi-droplet-fill',
    titulo: '+5 XP por dia com a meta de água',
    detalhe: 'Sem meta definida, vale 2 litros.',
  },
  { icone: 'bi-bullseye', titulo: '+50 XP por meta semanal cumprida', detalhe: 'Uma vez por meta, a cada semana.' },
  { icone: 'bi-trophy', titulo: 'XP extra por conquista', detalhe: 'Cada conquista desbloqueada dá um bônus.' },
  {
    icone: 'bi-clock-history',
    titulo: 'Registre em até 7 dias',
    detalhe: 'Atividades lançadas com mais de 7 dias de atraso não somam XP.',
  },
];

export function iconeOrigemXp(origem: string): string {
  if (origem === 'peso') return 'bi-speedometer';
  if (origem === 'exercicio') return 'bi-lightning-charge';
  if (origem === 'alimentacao') return 'bi-egg-fried';
  if (origem === 'calorias') return 'bi-check2-circle';
  if (origem === 'agua') return 'bi-droplet-fill';
  if (origem === 'meta') return 'bi-bullseye';
  if (origem === 'conquista') return 'bi-trophy';
  return 'bi-stars';
}
