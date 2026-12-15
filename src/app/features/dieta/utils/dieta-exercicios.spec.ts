import { ExercicioRegistro } from '@app/shared/models/dieta';
import { agruparPorSemana } from '../components/exercicio/exercicio-grafico/dieta-exercicio-grafico.component';
import { calcularResumoExercicios } from '../services/dieta-exercicio.service';
import { formatarDuracao } from './dieta-datas';
import { encontrarTipo, iconeTipo } from './dieta-tipos-exercicio';
import {
  horasMinutosParaSegundos,
  lerInteiro,
  segundosParaHorasMinutos,
  validarExercicioEntrada,
} from './dieta-validacoes';

function local(ano: number, mes: number, dia: number, hora = 12, min = 0): Date {
  return new Date(ano, mes - 1, dia, hora, min);
}

function ex(id: number, data: Date | null, tempo: number, criacao: Date = data ?? new Date(), tipo = 'Corrida'): ExercicioRegistro {
  return {
    id,
    created_at: criacao.toISOString(),
    data_registro: data ? data.toISOString() : null,
    tempo,
    tipo_exercicio: tipo,
  };
}

describe('Dieta — conversão de duração', () => {
  it('horas e minutos → segundos (inteiro)', () => {
    expect(horasMinutosParaSegundos(0, 30)).toBe(1800);
    expect(horasMinutosParaSegundos(0, 45)).toBe(2700);
    expect(horasMinutosParaSegundos(1, 0)).toBe(3600);
    expect(horasMinutosParaSegundos(1, 30)).toBe(5400);
    expect(Number.isInteger(horasMinutosParaSegundos(2, 59)!)).toBeTrue();
  });

  it('recusa valores inválidos', () => {
    expect(horasMinutosParaSegundos(0, 60)).toBeNull();
    expect(horasMinutosParaSegundos(-1, 0)).toBeNull();
    expect(horasMinutosParaSegundos(0.5, 0)).toBeNull();
    expect(lerInteiro('1,5')).toBeNull();
    expect(lerInteiro('-2')).toBeNull();
    expect(lerInteiro('')).toBe(0);
    expect(lerInteiro(' 45 ')).toBe(45);
  });

  it('segundos → horas e minutos (ida e volta)', () => {
    for (const s of [1800, 2700, 3600, 5400, 60, 86400]) {
      const { horas, minutos } = segundosParaHorasMinutos(s);
      expect(horasMinutosParaSegundos(horas, minutos)).toBe(s);
    }
    expect(segundosParaHorasMinutos(5400)).toEqual({ horas: 1, minutos: 30 });
    // registro antigo com segundos quebrados arredonda ao minuto, sem gerar "60 min"
    expect(segundosParaHorasMinutos(3599)).toEqual({ horas: 1, minutos: 0 });
  });

  it('formata para exibição', () => {
    expect(formatarDuracao(5400)).toBe('1h 30min');
    expect(formatarDuracao(2700)).toBe('45 min');
  });
});

describe('Dieta — validação de exercício', () => {
  const agora = local(2026, 12, 16, 12);
  const ok = { tipo: 'Corrida', segundos: 1800, dataRegistro: local(2026, 12, 16, 7) };

  it('aceita entrada válida', () => {
    expect(validarExercicioEntrada(ok, agora)).toBeNull();
  });

  it('recusa duração zero, negativa, fracionária ou acima de 24h', () => {
    expect(validarExercicioEntrada({ ...ok, segundos: 0 }, agora)).toContain('maior que zero');
    expect(validarExercicioEntrada({ ...ok, segundos: -60 }, agora)).toContain('maior que zero');
    expect(validarExercicioEntrada({ ...ok, segundos: 90.5 }, agora)).toContain('maior que zero');
    expect(validarExercicioEntrada({ ...ok, segundos: 86401 }, agora)).toContain('24 horas');
  });

  it('recusa tipo vazio, tipo longo e data futura', () => {
    expect(validarExercicioEntrada({ ...ok, tipo: '  ' }, agora)).toContain('tipo');
    expect(validarExercicioEntrada({ ...ok, tipo: 'x'.repeat(51) }, agora)).toContain('50');
    expect(validarExercicioEntrada({ ...ok, dataRegistro: local(2026, 12, 17) }, agora)).toContain('futuro');
  });

  it('reconhece tipos do catálogo ignorando acentos e caixa', () => {
    expect(encontrarTipo('musculacao')?.rotulo).toBe('Musculação');
    expect(encontrarTipo('NATAÇÃO')?.rotulo).toBe('Natação');
    expect(encontrarTipo('Crossfit')).toBeNull();
    expect(iconeTipo('Crossfit')).toBe('bi-activity');
  });
});

describe('Dieta — estatísticas de exercício', () => {
  const agora = local(2026, 12, 16, 20); // quarta-feira

  it('várias sessões no mesmo dia: sessões distintas, um dia ativo', () => {
    const r = calcularResumoExercicios(
      [ex(1, local(2026, 12, 16, 7), 1800), ex(2, local(2026, 12, 16, 18), 2700), ex(3, local(2026, 12, 16, 19), 600)],
      agora,
    );
    expect(r.totalSessoes).toBe(3);
    expect(r.diasAtivosTotal).toBe(1);
    expect(r.diasAtivosSemana).toEqual(['2026-12-16']);
    expect(r.sequenciaAtual).toBe(1);
  });

  it('semana de segunda a domingo; domingo anterior fica fora', () => {
    const r = calcularResumoExercicios(
      [ex(1, local(2026, 12, 13, 23, 30), 3600), ex(2, local(2026, 12, 14, 0, 10), 1800)],
      agora,
    );
    expect(r.sessoesSemana).toBe(1);
    expect(r.segundosSemana).toBe(1800);
    expect(r.sequenciaAtual).toBe(0); // 15/12 sem treino quebra a sequência
    expect(r.melhorSequencia).toBe(2); // 13 e 14 consecutivos
  });

  it('ignora datas futuras e não conta registros duplicados', () => {
    const r = calcularResumoExercicios(
      [ex(1, local(2026, 12, 15), 1800), ex(1, local(2026, 12, 15), 1800), ex(2, local(2026, 12, 18), 3600)],
      agora,
    );
    expect(r.totalSessoes).toBe(1);
    expect(r.totalSegundos).toBe(1800);
    expect(r.ultimaAtividade?.data.getDate()).toBe(15);
  });

  it('ordem cronológica pela data do exercício, não pela criação', () => {
    const r = calcularResumoExercicios(
      [
        ex(1, local(2026, 12, 15), 900, local(2026, 12, 15), 'Recente'),
        ex(2, local(2026, 12, 2), 900, local(2026, 12, 16, 19), 'Lançado depois'),
      ],
      agora,
    );
    expect(r.ultimaAtividade?.tipo).toBe('Recente');
  });

  it('registro sem data_registro usa created_at', () => {
    const r = calcularResumoExercicios([ex(1, null, 1200, local(2026, 12, 16, 6))], agora);
    expect(r.exercitouHoje).toBeTrue();
    expect(r.sessoesSemana).toBe(1);
  });
});

describe('Dieta — agrupamento semanal do gráfico', () => {
  const agora = local(2026, 12, 16, 20);

  it('soma segundos por semana e só então arredonda', () => {
    const semanas = agruparPorSemana(
      [ex(1, local(2026, 12, 15), 89), ex(2, local(2026, 12, 16), 89), ex(3, local(2026, 12, 9), 3600)],
      agora,
      3,
    );
    expect(semanas.length).toBe(3);
    expect(semanas[2]!.segundos).toBe(178);
    expect(semanas[2]!.minutos).toBe(3);
    expect(semanas[2]!.sessoes).toBe(2);
    expect(semanas[1]!.minutos).toBe(60);
    expect(semanas[0]!.sessoes).toBe(0);
  });

  it('ignora registros futuros e fora da janela', () => {
    const semanas = agruparPorSemana(
      [ex(1, local(2026, 12, 19), 3600), ex(2, local(2025, 1, 1), 3600)],
      agora,
      2,
    );
    expect(semanas.every((s) => s.sessoes === 0)).toBeTrue();
  });
});
