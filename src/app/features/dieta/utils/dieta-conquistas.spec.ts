import { AlertaService } from '@app/core/services/alerta.service';
import { ConquistaCatalogo } from '@app/shared/models/dieta';
import { agruparConquistas } from '../pages/conquistas/dieta-conquistas.component';
import { avisarSucesso } from './dieta-feedback';

function c(id: string, categoria: string | null, desbloqueada = false): ConquistaCatalogo {
  return {
    id, codigo: id, nome: id, descricao: null, icone: null, xp_recompensa: 10, categoria,
    desbloqueada_em: desbloqueada ? '2026-12-10T10:00:00Z' : null,
  };
}

describe('Dieta — conquistas', () => {
  it('agrupa por categoria em ordem fixa e conta desbloqueadas', () => {
    const g = agruparConquistas([
      c('a', 'metas'), c('b', 'peso', true), c('c', 'exercicio'), c('d', 'peso'), c('e', 'misteriosa', true), c('f', null),
    ]);
    expect(g.map((x) => x.chave)).toEqual(['peso', 'exercicio', 'metas', 'outras']);
    expect(g[0]!.itens.map((x) => x.id)).toEqual(['b', 'd']);
    expect(g[0]!.desbloqueadas).toBe(1);
    expect(g[3]!.itens.length).toBe(2);
  });

  it('alimentação aparece entre exercícios e sequência', () => {
    const g = agruparConquistas([c('s', 'sequencia'), c('al', 'alimentacao'), c('ex', 'exercicio')]);
    expect(g.map((x) => x.chave)).toEqual(['exercicio', 'alimentacao', 'sequencia']);
    expect(g[1]!.titulo).toBe('Alimentação');
  });

  it('aviso comum sem conquistas e comemoração com conquistas', () => {
    const chamadas: [string, string][] = [];
    const alerta = { sucesso: (t: string, m: string) => chamadas.push([t, m]) } as unknown as AlertaService;

    avisarSucesso(alerta, 'Pesagem registrada', '80 kg registrado.', { ok: true });
    avisarSucesso(alerta, 'Pesagem registrada', '80 kg registrado.', {
      ok: true,
      conquistas: [{ nome: 'Primeiro passo', xp: 20 }, { nome: 'Primeiro treino', xp: 20 }],
    });

    expect(chamadas[0]).toEqual(['Pesagem registrada', '80 kg registrado.']);
    expect(chamadas[1]![0]).toContain('2 conquistas');
    expect(chamadas[1]![1]).toContain('Primeiro passo, Primeiro treino (+40 XP)');
  });
});
