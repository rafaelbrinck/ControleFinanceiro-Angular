import { DietaMeta, DietaNivel, ExercicioRegistro, ResumoPeso } from '@app/shared/models/dieta';
import { calcularResumoPeso } from '../services/dieta-peso.service';
import { calcularResumoExercicios } from '../services/dieta-exercicio.service';
import { calcularProgressoNivel } from '../services/dieta-gamificacao.service';
import { calcularProgressoMetas } from '../services/dieta-metas.service';
import {
  calcularSequencias,
  chaveDiaLocal,
  formatarDuracao,
  inicioSemanaLocal,
} from './dieta-datas';

/** Data local (mês 1-12). */
function local(ano: number, mes: number, dia: number, hora = 12, min = 0): Date {
  return new Date(ano, mes - 1, dia, hora, min);
}

function ex(data: Date, tempo: number, tipo = 'Corrida', id = 1): ExercicioRegistro {
  return { id, created_at: data.toISOString(), data_registro: data.toISOString(), tempo, tipo_exercicio: tipo };
}

describe('Dieta — utilitários de data', () => {
  it('formata durações em segundos', () => {
    expect(formatarDuracao(1800)).toBe('30 min');
    expect(formatarDuracao(2700)).toBe('45 min');
    expect(formatarDuracao(3600)).toBe('1h');
    expect(formatarDuracao(5400)).toBe('1h 30min');
    expect(formatarDuracao(0)).toBe('0 min');
  });

  it('semana começa na segunda-feira (horário local)', () => {
    // 14/12/2026 é segunda; 20/12/2026 é domingo
    expect(chaveDiaLocal(inicioSemanaLocal(local(2026, 12, 14, 0, 5)))).toBe('2026-12-14');
    expect(chaveDiaLocal(inicioSemanaLocal(local(2026, 12, 20, 23, 50)))).toBe('2026-12-14');
    expect(chaveDiaLocal(inicioSemanaLocal(local(2026, 12, 13, 10)))).toBe('2026-12-07');
  });

  it('calcula sequência atual e recorde com dias distintos', () => {
    const hoje = local(2026, 12, 14);
    const dias = new Set(['2026-12-14', '2026-12-13', '2026-12-12', '2026-12-08', '2026-12-07', '2026-12-06', '2026-12-05']);
    expect(calcularSequencias(dias, hoje)).toEqual({ atual: 3, melhor: 4 });
  });

  it('mantém a sequência de ontem enquanto hoje não tem atividade', () => {
    const hoje = local(2026, 12, 14);
    expect(calcularSequencias(new Set(['2026-12-13', '2026-12-12']), hoje).atual).toBe(2);
    expect(calcularSequencias(new Set(['2026-12-12']), hoje).atual).toBe(0);
  });

  it('sequência atravessa virada de mês e ano', () => {
    const hoje = local(2027, 1, 1);
    expect(calcularSequencias(new Set(['2027-01-01', '2026-12-31', '2026-12-30']), hoje).atual).toBe(3);
  });
});

describe('Dieta — resumo de exercícios', () => {
  const agora = local(2026, 12, 16, 21); // quarta-feira, após todos os treinos do dia

  it('soma totais, semana e conta dias ativos sem duplicar', () => {
    const r = calcularResumoExercicios(
      [
        ex(local(2026, 12, 16, 7), 1800, 'Corrida', 1),
        ex(local(2026, 12, 16, 19), 2700, 'Musculação', 2), // mesmo dia
        ex(local(2026, 12, 15, 7), 3600, 'Bike', 3),
        ex(local(2026, 12, 10, 7), 5400, 'Natação', 4), // semana passada
      ],
      agora,
    );
    expect(r.totalSessoes).toBe(4);
    expect(r.totalSegundos).toBe(13500);
    expect(r.sessoesSemana).toBe(3);
    expect(r.segundosSemana).toBe(8100);
    expect(r.diasAtivosSemana).toEqual(['2026-12-15', '2026-12-16']);
    expect(r.sequenciaAtual).toBe(2);
    expect(r.exercitouHoje).toBeTrue();
    expect(r.ultimaAtividade?.tipo).toBe('Musculação');
  });

  it('usa data_registro e não a ordem de criação', () => {
    const antigo = ex(local(2026, 12, 1), 600, 'Antigo', 9);
    antigo.created_at = local(2026, 12, 16, 20).toISOString(); // criado depois
    const r = calcularResumoExercicios([ex(local(2026, 12, 15), 900, 'Recente', 1), antigo], agora);
    expect(r.ultimaAtividade?.tipo).toBe('Recente');
  });

  it('sem registros retorna zeros e nenhuma atividade', () => {
    const r = calcularResumoExercicios([], agora);
    expect(r.totalSessoes).toBe(0);
    expect(r.ultimaAtividade).toBeNull();
    expect(r.sequenciaAtual).toBe(0);
  });
});

describe('Dieta — progresso de nível', () => {
  const n = (nivel: number, xp: number): DietaNivel => ({
    id: String(nivel), nivel, nome: `N${nivel}`, xp_minimo: xp, icone: null, descricao: null,
  });
  const niveis = [n(1, 0), n(2, 100), n(3, 300)];

  it('posiciona o XP entre os limites configurados', () => {
    const p = calcularProgressoNivel(150, niveis);
    expect(p.atual?.nivel).toBe(2);
    expect(p.proximo?.nivel).toBe(3);
    expect(p.xpParaProximo).toBe(150);
    expect(p.percentual).toBe(25);
  });

  it('nível máximo fica em 100%', () => {
    const p = calcularProgressoNivel(999, niveis);
    expect(p.atual?.nivel).toBe(3);
    expect(p.proximo).toBeNull();
    expect(p.percentual).toBe(100);
  });

  it('XP abaixo do primeiro nível não inventa nível', () => {
    const p = calcularProgressoNivel(20, [n(1, 50)]);
    expect(p.atual).toBeNull();
    expect(p.xpParaProximo).toBe(30);
    expect(p.percentual).toBe(40);
  });
});

describe('Dieta — progresso de metas', () => {
  const meta = (tipo: string, alvo: number): DietaMeta => ({
    id: tipo, tipo, titulo: tipo, descricao: null, valor_alvo: alvo, unidade: null,
    ativa: true, data_inicio: null, data_fim: null,
  });
  const exercicios = calcularResumoExercicios(
    [ex(local(2026, 12, 15), 5400, 'Bike', 1), ex(local(2026, 12, 16), 3600, 'Corrida', 2)],
    local(2026, 12, 16, 20),
  );
  const peso = { pesagensSemana: 1 } as ResumoPeso;

  it('calcula a partir dos registros reais', () => {
    const [min, sess, dias, pes] = calcularProgressoMetas(
      [meta('minutos_semana', 150), meta('sessoes_semana', 4), meta('dias_ativos_semana', 2), meta('pesagens_semana', 1)],
      exercicios,
      peso,
    );
    expect(min!.atual).toBe(150);
    expect(min!.concluida).toBeTrue();
    expect(sess!.atual).toBe(2);
    expect(sess!.percentual).toBe(50);
    expect(dias!.concluida).toBeTrue();
    expect(pes!.concluida).toBeTrue();
  });

  it('não troca dados indisponíveis por zero', () => {
    const [p] = calcularProgressoMetas([meta('minutos_semana', 150)], null, null);
    expect(p!.atual).toBeNull();
    expect(p!.concluida).toBeFalse();
  });

  it('marca tipos desconhecidos como não suportados', () => {
    const [p] = calcularProgressoMetas([meta('peso_alvo', 80)], exercicios, peso);
    expect(p!.suportada).toBeFalse();
    expect(p!.atual).toBeNull();
  });
});

describe('Dieta — resumo de peso', () => {
  const reg = (id: number, peso: number, medicao: Date | null, criacao: Date) => ({
    id,
    peso,
    data_registro: medicao ? medicao.toISOString() : null,
    created_at: criacao.toISOString(),
  });
  const agora = local(2026, 12, 16, 20);

  it('atual é a medição mais recente pela data da medição, não pela criação', () => {
    const r = calcularResumoPeso(
      [
        reg(1, 80, local(2026, 12, 15), local(2026, 12, 15)),
        reg(2, 82, local(2026, 12, 1), local(2026, 12, 16)), // lançada depois, medida antes
      ],
      null,
      agora,
    );
    expect(r.atual?.peso).toBe(80);
    expect(r.anterior?.peso).toBe(82);
    expect(r.diferenca).toBe(-2);
  });

  it('após excluir a mais recente, a próxima válida vira a atual', () => {
    const todos = [
      reg(1, 81.2, local(2026, 12, 10), local(2026, 12, 10)),
      reg(2, 80.6, local(2026, 12, 13), local(2026, 12, 13)),
      reg(3, 80.1, local(2026, 12, 16), local(2026, 12, 16)),
    ];
    const r = calcularResumoPeso(todos.filter((x) => x.id !== 3), null, agora);
    expect(r.atual?.peso).toBe(80.6);
    expect(r.anterior?.peso).toBe(81.2);
    expect(r.diferenca).toBe(-0.6);
  });

  it('registro sem data_registro usa created_at e conta na semana', () => {
    const r = calcularResumoPeso([reg(1, 79.5, null, local(2026, 12, 15, 7))], null, agora);
    expect(r.atual?.peso).toBe(79.5);
    expect(r.pesagensSemana).toBe(1);
    expect(r.anterior).toBeNull();
    expect(r.diferenca).toBeNull();
  });

  it('sem pesagens não inventa valores', () => {
    const r = calcularResumoPeso([], null, agora);
    expect(r.atual).toBeNull();
    expect(r.historicoRecente.length).toBe(0);
    expect(r.pesagensSemana).toBe(0);
  });
});
