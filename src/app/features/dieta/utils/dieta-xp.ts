/**
 * Regras de XP — apenas para EXIBIÇÃO. O cálculo oficial fica no banco
 * (database/dieta/07b-xp.sql e 07c-conquistas.sql); se mudar lá, atualize aqui.
 */
export const REGRAS_XP: readonly { icone: string; titulo: string; detalhe: string }[] = [
  { icone: 'bi-speedometer', titulo: '+10 XP por pesagem', detalhe: 'Conta 1 pesagem por dia.' },
  {
    icone: 'bi-lightning-charge',
    titulo: '+20 XP por treino',
    detalhe: 'Mais 1 XP a cada 5 min (até 2h). Contam 2 treinos por dia.',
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
  if (origem === 'meta') return 'bi-bullseye';
  if (origem === 'conquista') return 'bi-trophy';
  return 'bi-stars';
}
