import { AlertaService } from '@app/core/services/alerta.service';
import { ResultadoOperacao } from '@app/shared/models/dieta';
import { formatarInteiro } from './dieta-datas';

/**
 * Aviso de sucesso de uma operação. Se a operação desbloqueou conquistas,
 * o aviso vira a comemoração (o alerta do app mostra uma mensagem por vez).
 */
export function avisarSucesso(alerta: AlertaService, titulo: string, mensagem: string, res: ResultadoOperacao): void {
  const novas = res.ok ? (res.conquistas ?? []) : [];
  if (!novas.length) {
    alerta.sucesso(titulo, mensagem);
    return;
  }
  const xp = novas.reduce((s, c) => s + c.xp, 0);
  const nomes = novas.map((c) => c.nome).join(', ');
  alerta.sucesso(
    novas.length === 1 ? '🏆 Conquista desbloqueada!' : `🏆 ${novas.length} conquistas desbloqueadas!`,
    `${mensagem} Você desbloqueou: ${nomes}${xp > 0 ? ` (+${formatarInteiro(xp)} XP)` : ''}.`,
  );
}
