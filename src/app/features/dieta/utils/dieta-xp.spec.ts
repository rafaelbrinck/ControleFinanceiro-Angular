import { somarXp } from '../services/dieta-gamificacao.service';
import { iconeOrigemXp } from './dieta-xp';

describe('Dieta — soma de XP', () => {
  const agora = new Date(2026, 11, 16, 20); // quarta-feira
  const l = (d: Date, pontos: number) => ({ pontos, created_at: d.toISOString() });

  it('soma total e só a semana atual (segunda a domingo)', () => {
    const r = somarXp(
      [
        l(new Date(2026, 11, 16, 8), 26), // quarta
        l(new Date(2026, 11, 14, 0, 5), 10), // segunda
        l(new Date(2026, 11, 13, 23, 50), 44), // domingo anterior
      ],
      agora,
    );
    expect(r.total).toBe(80);
    expect(r.semana).toBe(36);
  });

  it('ignora valores inválidos e trunca frações', () => {
    const r = somarXp([l(agora, NaN), l(agora, 10.9)], agora);
    expect(r.total).toBe(10);
  });

  it('ícone por origem', () => {
    expect(iconeOrigemXp('peso')).toBe('bi-speedometer');
    expect(iconeOrigemXp('outra')).toBe('bi-stars');
  });
});
