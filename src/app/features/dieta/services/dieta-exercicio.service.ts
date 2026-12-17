import { Injectable, inject } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import {
  ExercicioEntrada,
  ExercicioRegistro,
  ResultadoOperacao,
  ResumoExercicios,
} from '@app/shared/models/dieta';
import {
  calcularSequencias,
  chaveDiaLocal,
  dataEfetiva,
  inicioSemanaLocal,
} from '../utils/dieta-datas';
import { validarExercicioEntrada } from '../utils/dieta-validacoes';
import { DietaConquistasService } from './dieta-conquistas.service';
import { DietaGamificacaoService } from './dieta-gamificacao.service';
import {
  RecursoDieta,
  buscarTodasPaginas,
  historicoPronto,
  obterIdUsuarioAutenticado,
} from './dieta-recurso';
import { registrarErro } from '@app/core/logs/registro-erros';

const COLUNAS = 'id, created_at, data_registro, tempo, tipo_exercicio';
const MSG_SESSAO = 'Sua sessão expirou. Entre novamente para continuar.';
const MSG_SEM_PERMISSAO =
  'Registro não encontrado ou você não tem permissão para alterá-lo.';

@Injectable({ providedIn: 'root' })
export class DietaExercicioService {
  private readonly gamificacao = inject(DietaGamificacaoService);
  private readonly conquistas = inject(DietaConquistasService);

  /** Histórico completo, do mais recente para o mais antigo (data do exercício). */
  readonly historico = new RecursoDieta<ExercicioRegistro[]>(
    (id) => this.carregarHistorico(id),
    'Não foi possível carregar seu histórico de exercícios.',
  );

  /**
   * Estatísticas do dashboard, derivadas do mesmo histórico (mesma regra de
   * data e ordenação) para que dashboard e página nunca divirjam.
   * O PostgREST do projeto não tem agregações habilitadas, então o cálculo é local.
   */
  readonly resumo = new RecursoDieta<ResumoExercicios>(
    async () => calcularResumoExercicios(await historicoPronto(this.historico)),
    'Não foi possível carregar seus exercícios.',
  );

  limparEstado(): void {
    this.resumo.limpar();
    this.historico.limpar();
  }

  // ─── Escrita ────────────────────────────────────────────────

  async criar(entrada: ExercicioEntrada): Promise<ResultadoOperacao> {
    const invalido = validarExercicioEntrada(entrada);
    if (invalido) return { ok: false, erro: invalido };

    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const { error } = await supabase
      .from('Exercicio')
      .insert({ id_usuario: idUsuario, ...this.colunas(entrada) })
      .select('id')
      .single();

    if (error) return this.falha('Erro ao registrar exercício', error.message, 'Não foi possível registrar o exercício.');
    await this.aposAlteracao();
    return { ok: true, conquistas: await this.conquistas.buscarNovas() };
  }

  async atualizar(id: number, entrada: ExercicioEntrada): Promise<ResultadoOperacao> {
    const invalido = validarExercicioEntrada(entrada);
    if (invalido) return { ok: false, erro: invalido };

    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    // O filtro por usuário é defesa em profundidade; a garantia real é o RLS.
    const { data, error } = await supabase
      .from('Exercicio')
      .update(this.colunas(entrada))
      .eq('id', id)
      .eq('id_usuario', idUsuario)
      .select('id');

    if (error) return this.falha('Erro ao atualizar exercício', error.message, 'Não foi possível salvar as alterações.');
    if (!data?.length) return { ok: false, erro: MSG_SEM_PERMISSAO };
    await this.aposAlteracao();
    return { ok: true, conquistas: await this.conquistas.buscarNovas() };
  }

  async excluir(id: number): Promise<ResultadoOperacao> {
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const { data, error } = await supabase
      .from('Exercicio')
      .delete()
      .eq('id', id)
      .eq('id_usuario', idUsuario)
      .select('id');

    if (error) return this.falha('Erro ao excluir exercício', error.message, 'Não foi possível excluir o exercício.');
    if (!data?.length) return { ok: false, erro: MSG_SEM_PERMISSAO };
    await this.aposAlteracao();
    return { ok: true };
  }

  /** Colunas gravadas (o dono vem só da sessão, nunca da entrada). */
  private colunas(e: ExercicioEntrada) {
    return {
      tipo_exercicio: e.tipo.trim(),
      tempo: Math.trunc(e.segundos),
      data_registro: e.dataRegistro.toISOString(),
    };
  }

  /**
   * Recarrega o histórico e invalida os dados derivados (estatísticas do dashboard,
   * metas calculadas a partir delas e XP/conquistas, que podem mudar por triggers).
   */
  private async aposAlteracao(): Promise<void> {
    this.resumo.limpar();
    this.gamificacao.limparEstado();
    this.conquistas.limparEstado();
    await this.historico.carregar(true);
  }

  private falha(log: string, detalhe: string, mensagem: string): ResultadoOperacao {
    registrarErro('dieta', log, detalhe);
    return { ok: false, erro: mensagem };
  }

  // ─── Leitura ────────────────────────────────────────────────

  private async carregarHistorico(idUsuario: string): Promise<ExercicioRegistro[]> {
    const linhas = await buscarTodasPaginas<ExercicioRegistro>((de, ate) =>
      supabase
        .from('Exercicio')
        .select(COLUNAS)
        .eq('id_usuario', idUsuario)
        .order('id', { ascending: true }) // ordem estável para a paginação
        .range(de, ate),
    );
    return linhas
      .map((r) => ({ ...r, tempo: Math.max(0, Math.trunc(Number(r.tempo) || 0)) }))
      .sort((a, b) => dataEfetiva(b).getTime() - dataEfetiva(a).getTime() || b.id - a.id);
  }
}

/**
 * Cálculo puro (exportado para testes).
 * - Data do exercício: data_registro (created_at só em registros antigos sem ela).
 * - Semana: segunda a domingo, horário local.
 * - Registros com data futura são ignorados nas estatísticas.
 * - Várias sessões no mesmo dia contam como sessões distintas, mas um único dia ativo.
 */
export function calcularResumoExercicios(
  registros: ExercicioRegistro[],
  agora: Date = new Date(),
): ResumoExercicios {
  const limite = agora.getTime();
  const inicioSemana = inicioSemanaLocal(agora).getTime();
  const fimSemana = inicioSemana + 7 * 24 * 60 * 60 * 1000;
  const diasAtivos = new Set<string>();
  const diasSemana = new Set<string>();
  const vistos = new Set<number>();

  let totalSessoes = 0;
  let totalSegundos = 0;
  let sessoesSemana = 0;
  let segundosSemana = 0;
  let ultima: { reg: ExercicioRegistro; data: Date } | null = null;

  for (const reg of registros) {
    if (vistos.has(reg.id)) continue; // evita contagem dupla
    vistos.add(reg.id);

    const data = dataEfetiva(reg);
    const t = data.getTime();
    if (!Number.isFinite(t) || t > limite) continue;

    const segundos = Math.max(0, Math.trunc(Number(reg.tempo) || 0));
    const chave = chaveDiaLocal(data);

    totalSessoes++;
    totalSegundos += segundos;
    diasAtivos.add(chave);

    if (t >= inicioSemana && t < fimSemana) {
      sessoesSemana++;
      segundosSemana += segundos;
      diasSemana.add(chave);
    }
    if (!ultima || t > ultima.data.getTime()) {
      ultima = { reg, data };
    }
  }

  const { atual, melhor } = calcularSequencias(diasAtivos, agora);

  return {
    totalSessoes,
    totalSegundos,
    sessoesSemana,
    segundosSemana,
    diasAtivosSemana: [...diasSemana].sort(),
    diasAtivosTotal: diasAtivos.size,
    ultimaAtividade: ultima
      ? {
          tipo: ultima.reg.tipo_exercicio?.trim() || 'Exercício',
          segundos: Math.max(0, Math.trunc(Number(ultima.reg.tempo) || 0)),
          data: ultima.data,
        }
      : null,
    sequenciaAtual: atual,
    melhorSequencia: melhor,
    exercitouHoje: diasAtivos.has(chaveDiaLocal(agora)),
  };
}
