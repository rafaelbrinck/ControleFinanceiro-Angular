import { Injectable, inject } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import {
  PesoEntrada,
  PesoPonto,
  PesoRegistro,
  ResultadoOperacao,
  ResumoPeso,
} from '@app/shared/models/dieta';
import { dataEfetiva, inicioSemanaLocal } from '../utils/dieta-datas';
import { validarPesoEntrada } from '../utils/dieta-validacoes';
import { DietaConquistasService } from './dieta-conquistas.service';
import { DietaGamificacaoService } from './dieta-gamificacao.service';
import {
  RecursoDieta,
  buscarTodasPaginas,
  historicoPronto,
  obterIdUsuarioAutenticado,
} from './dieta-recurso';
import { registrarErro } from '@app/core/logs/registro-erros';

/** Quantidade de medições usadas no indicador de evolução do dashboard. */
const PONTOS_EVOLUCAO = 8;
const COLUNAS = 'id, created_at, data_registro, peso';
const MSG_SESSAO = 'Sua sessão expirou. Entre novamente para continuar.';
const MSG_SEM_PERMISSAO =
  'Registro não encontrado ou você não tem permissão para alterá-lo.';

@Injectable({ providedIn: 'root' })
export class DietaPesoService {
  private readonly gamificacao = inject(DietaGamificacaoService);
  private readonly conquistas = inject(DietaConquistasService);

  /** Resumo de peso do dashboard (últimas medições + contagem da semana). */
  readonly resumo = new RecursoDieta<ResumoPeso>(
    (id) => this.carregarResumo(id),
    'Não foi possível carregar seus dados de peso.',
  );

  /** Histórico completo, do mais recente para o mais antigo (data da medição). */
  readonly historico = new RecursoDieta<PesoRegistro[]>(
    (id) => this.carregarHistorico(id),
    'Não foi possível carregar seu histórico de pesagens.',
  );

  limparEstado(): void {
    this.resumo.limpar();
    this.historico.limpar();
  }

  // ─── Escrita ────────────────────────────────────────────────

  async criar(entrada: PesoEntrada): Promise<ResultadoOperacao> {
    const invalido = validarPesoEntrada(entrada);
    if (invalido) return { ok: false, erro: invalido };

    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const { error } = await supabase
      .from('Peso')
      .insert({
        id_usuario: idUsuario,
        peso: arredondar(entrada.peso),
        data_registro: entrada.dataRegistro.toISOString(),
      })
      .select('id')
      .single();

    if (error) return this.falha('Erro ao registrar pesagem', error.message, 'Não foi possível registrar a pesagem.');
    await this.aposAlteracao();
    return { ok: true, conquistas: await this.conquistas.buscarNovas() };
  }

  async atualizar(id: number, entrada: PesoEntrada): Promise<ResultadoOperacao> {
    const invalido = validarPesoEntrada(entrada);
    if (invalido) return { ok: false, erro: invalido };

    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    // O filtro por usuário é defesa em profundidade; a garantia real é o RLS.
    const { data, error } = await supabase
      .from('Peso')
      .update({
        peso: arredondar(entrada.peso),
        data_registro: entrada.dataRegistro.toISOString(),
      })
      .eq('id', id)
      .eq('id_usuario', idUsuario)
      .select('id');

    if (error) return this.falha('Erro ao atualizar pesagem', error.message, 'Não foi possível salvar as alterações.');
    if (!data?.length) return { ok: false, erro: MSG_SEM_PERMISSAO };
    await this.aposAlteracao();
    return { ok: true, conquistas: await this.conquistas.buscarNovas() };
  }

  async excluir(id: number): Promise<ResultadoOperacao> {
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const { data, error } = await supabase
      .from('Peso')
      .delete()
      .eq('id', id)
      .eq('id_usuario', idUsuario)
      .select('id');

    if (error) return this.falha('Erro ao excluir pesagem', error.message, 'Não foi possível excluir a pesagem.');
    if (!data?.length) return { ok: false, erro: MSG_SEM_PERMISSAO };
    await this.aposAlteracao();
    return { ok: true };
  }

  /**
   * Recarrega o histórico e invalida os dados derivados. XP e conquistas podem
   * mudar por triggers no banco, então também são recarregados na próxima visita.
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

  private async carregarHistorico(idUsuario: string): Promise<PesoRegistro[]> {
    const linhas = await buscarTodasPaginas<PesoRegistro>((de, ate) =>
      supabase
        .from('Peso')
        .select(COLUNAS)
        .eq('id_usuario', idUsuario)
        .order('data_registro', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .range(de, ate),
    );
    return linhas
      .map((r) => ({ ...r, peso: Number(r.peso) }))
      .filter((r) => Number.isFinite(r.peso))
      .sort((a, b) => dataEfetiva(b).getTime() - dataEfetiva(a).getTime());
  }

  /**
   * O resumo do dashboard é derivado do mesmo histórico (mesma ordenação pela
   * data da medição), para que dashboard e página de peso nunca divirjam —
   * inclusive ao excluir a pesagem mais recente.
   */
  private async carregarResumo(idUsuario: string): Promise<ResumoPeso> {
    const [registros, perfil] = await Promise.all([
      historicoPronto(this.historico),
      // Mesmo critério da gravação (DietaMetasService): o perfil mais antigo do usuário.
      supabase
        .from('dieta_perfil')
        .select('peso_meta')
        .eq('id_usuario', idUsuario)
        .order('created_at', { ascending: true })
        .limit(1),
    ]);

    // A meta é complementar: falha no perfil não derruba o card de peso.
    if (perfil.error) registrarErro('dieta', 'Erro ao carregar perfil da dieta', perfil.error);
    const meta = perfil.data?.[0]?.peso_meta;
    const pesoMeta = meta != null && Number.isFinite(Number(meta)) ? Number(meta) : null;

    return calcularResumoPeso(registros, pesoMeta);
  }
}

/**
 * Cálculo puro (exportado para testes).
 * `registros` em qualquer ordem; a cronologia usa data_registro (ou created_at
 * em registros antigos sem data de medição).
 */
export function calcularResumoPeso(
  registros: PesoRegistro[],
  pesoMeta: number | null,
  agora: Date = new Date(),
): ResumoPeso {
  const inicioSemana = inicioSemanaLocal(agora).getTime();
  const fimSemana = inicioSemana + 7 * 24 * 60 * 60 * 1000;

  const todos: PesoPonto[] = registros
    .map((r) => ({ data: dataEfetiva(r), peso: Number(r.peso) }))
    .filter((p) => Number.isFinite(p.peso))
    .sort((a, b) => a.data.getTime() - b.data.getTime());

  const pontos = todos.slice(-PONTOS_EVOLUCAO);
  const atual = pontos.at(-1) ?? null;
  const anterior = pontos.length > 1 ? pontos.at(-2)! : null;
  const pesagensSemana = todos.filter((p) => {
    const t = p.data.getTime();
    return t >= inicioSemana && t < fimSemana;
  }).length;

  return {
    historicoRecente: pontos,
    atual,
    anterior,
    diferenca: atual && anterior ? arredondar(atual.peso - anterior.peso) : null,
    pesagensSemana,
    pesoMeta,
  };
}

function arredondar(v: number): number {
  return Math.round(v * 100) / 100;
}
