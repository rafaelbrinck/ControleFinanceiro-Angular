import { Injectable } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { ResultadoOperacao } from '@app/shared/models/dieta';
import {
  CHAVES_MEDIDAS,
  MedidaEntrada,
  MedidaRegistro,
  normalizarMedida,
  ordenarMedidas,
  validarMedidaEntrada,
} from '../utils/dieta-medidas';
import { ErroDieta, RecursoDieta, buscarTodasPaginas, obterIdUsuarioAutenticado } from './dieta-recurso';
import { registrarErro } from '@app/core/logs/registro-erros';

const TABELA = 'dieta_medidas';
const COLUNAS = ['id', 'data_medicao', 'observacao', 'created_at', ...CHAVES_MEDIDAS].join(', ');
const MSG_SESSAO = 'Sua sessão expirou. Entre novamente para continuar.';
const MSG_SQL = 'As medidas corporais ainda não foram ativadas no banco (falta rodar o SQL 17).';
const MSG_SEM_PERMISSAO = 'Medição não encontrada ou você não tem permissão para alterá-la.';
const FALTA_SQL = /dieta_medidas|42P01|PGRST205/;
const DIA_REPETIDO = /dieta_medidas_um_por_dia|23505|duplicate key/;

/** Medidas corporais (cintura, quadril…). Cada um só acessa as suas (RLS). */
@Injectable({ providedIn: 'root' })
export class DietaMedidasService {
  /** Histórico completo, mais recente primeiro. */
  readonly historico = new RecursoDieta<MedidaRegistro[]>(
    (id) => this.carregar(id),
    'Não foi possível carregar suas medidas.',
  );

  limparEstado(): void {
    this.historico.limpar();
  }

  async criar(e: MedidaEntrada): Promise<ResultadoOperacao> {
    const invalido = validarMedidaEntrada(e);
    if (invalido) return { ok: false, erro: invalido };
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const { error } = await supabase
      .from(TABELA)
      .insert({ id_usuario: idUsuario, ...this.colunas(e) })
      .select('id')
      .single();
    if (error) return this.falha('Erro ao registrar medidas', error.message, 'Não foi possível registrar as medidas.');
    await this.historico.carregar(true);
    return { ok: true };
  }

  async atualizar(id: string, e: MedidaEntrada): Promise<ResultadoOperacao> {
    const invalido = validarMedidaEntrada(e);
    if (invalido) return { ok: false, erro: invalido };
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    // O filtro por usuário é defesa em profundidade; a garantia real é o RLS.
    const { data, error } = await supabase
      .from(TABELA)
      .update(this.colunas(e))
      .eq('id', id)
      .eq('id_usuario', idUsuario)
      .select('id');
    if (error) return this.falha('Erro ao atualizar medidas', error.message, 'Não foi possível salvar as alterações.');
    if (!data?.length) return { ok: false, erro: MSG_SEM_PERMISSAO };
    await this.historico.carregar(true);
    return { ok: true };
  }

  async excluir(id: string): Promise<ResultadoOperacao> {
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };
    const { data, error } = await supabase.from(TABELA).delete().eq('id', id).eq('id_usuario', idUsuario).select('id');
    if (error) return this.falha('Erro ao excluir medidas', error.message, 'Não foi possível excluir a medição.');
    if (!data?.length) return { ok: false, erro: MSG_SEM_PERMISSAO };
    await this.historico.carregar(true);
    return { ok: true };
  }

  /** Campos gravados: todas as medidas (vazias viram null, para apagar de verdade). */
  private colunas(e: MedidaEntrada): Record<string, unknown> {
    const c: Record<string, unknown> = {
      data_medicao: e.dataMedicao,
      observacao: e.observacao.trim() || null,
    };
    for (const k of CHAVES_MEDIDAS) c[k] = e.valores[k] ?? null;
    return c;
  }

  private falha(log: string, detalhe: string, mensagem: string): ResultadoOperacao {
    registrarErro('dieta', log, detalhe);
    if (DIA_REPETIDO.test(detalhe)) {
      return { ok: false, erro: 'Já existe uma medição nesse dia. Abra a do histórico para editar.' };
    }
    if (FALTA_SQL.test(detalhe)) return { ok: false, erro: MSG_SQL };
    return { ok: false, erro: mensagem };
  }

  private async carregar(idUsuario: string): Promise<MedidaRegistro[]> {
    try {
      const linhas = await buscarTodasPaginas<Record<string, unknown>>((de, ate) =>
        supabase
          .from(TABELA)
          .select(COLUNAS)
          .eq('id_usuario', idUsuario)
          .order('data_medicao', { ascending: false })
          .range(de, ate) as unknown as PromiseLike<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>,
      );
      return ordenarMedidas(linhas.map(normalizarMedida));
    } catch (e) {
      if (e instanceof Error && FALTA_SQL.test(e.message)) throw new ErroDieta(MSG_SQL);
      throw e;
    }
  }
}
