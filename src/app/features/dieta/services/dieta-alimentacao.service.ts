import { Injectable, inject } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import {
  AlimentoEntrada,
  AlimentoRegistro,
  ResultadoOperacao,
  ResumoAlimentacao,
} from '@app/shared/models/dieta';
import { calcularResumoAlimentacao, validarAlimentoEntrada } from '../utils/dieta-alimentacao';
import {
  ErroDieta,
  RecursoDieta,
  buscarTodasPaginas,
  historicoPronto,
  obterIdUsuarioAutenticado,
} from './dieta-recurso';
import { DietaConquistasService } from './dieta-conquistas.service';
import { DietaGamificacaoService } from './dieta-gamificacao.service';
import { registrarErro } from '@app/core/logs/registro-erros';

const COLUNAS =
  'id, data_registro, tipo_refeicao, nome, quantidade, calorias, proteinas, carboidratos, gorduras, id_catalogo, gramas';
const MSG_SESSAO = 'Sua sessão expirou. Entre novamente para continuar.';
const MSG_SEM_PERMISSAO = 'Registro não encontrado ou você não tem permissão para alterá-lo.';
/** Erro do PostgREST quando a tabela ainda não existe (SQL da etapa 08 não aplicado). */
const TABELA_AUSENTE = /relation .*dieta_alimentos|42P01|PGRST205/;
/** Colunas do catálogo ainda não existem (SQL da etapa 09 não aplicado). */
const COLUNA_CATALOGO_AUSENTE = /id_catalogo|gramas|42703/;
const MSG_SQL_09 = 'O catálogo de alimentos ainda não foi ativado no banco (falta rodar o SQL da etapa 09).';

@Injectable({ providedIn: 'root' })
export class DietaAlimentacaoService {
  private readonly gamificacao = inject(DietaGamificacaoService);
  private readonly conquistas = inject(DietaConquistasService);

  /** Histórico completo de alimentos, do mais recente para o mais antigo. */
  readonly historico = new RecursoDieta<AlimentoRegistro[]>(
    (id) => this.carregarHistorico(id),
    'Não foi possível carregar sua alimentação.',
  );

  /** Resumo do dashboard, derivado do mesmo histórico + meta do perfil. */
  readonly resumo = new RecursoDieta<ResumoAlimentacao>(
    (id) => this.carregarResumo(id),
    'Não foi possível carregar sua alimentação.',
  );

  limparEstado(): void {
    this.resumo.limpar();
    this.historico.limpar();
  }

  // ─── Escrita ────────────────────────────────────────────────

  async criar(entrada: AlimentoEntrada): Promise<ResultadoOperacao> {
    const invalido = validarAlimentoEntrada(entrada);
    if (invalido) return { ok: false, erro: invalido };

    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const { error } = await supabase
      .from('dieta_alimentos')
      .insert({ id_usuario: idUsuario, ...this.colunas(entrada) })
      .select('id')
      .single();

    if (error) return this.falha('Erro ao registrar alimento', error.message, 'Não foi possível registrar o alimento.');
    await this.aposAlteracao();
    return { ok: true, conquistas: await this.conquistas.buscarNovas() };
  }

  /** Registra vários alimentos de uma vez (repetir refeição). */
  async copiar(entradas: AlimentoEntrada[]): Promise<ResultadoOperacao> {
    if (!entradas.length) return { ok: false, erro: 'Não há alimentos para repetir.' };
    for (const e of entradas) {
      const invalido = validarAlimentoEntrada(e);
      if (invalido) return { ok: false, erro: `${e.nome}: ${invalido}` };
    }
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const { error } = await supabase
      .from('dieta_alimentos')
      .insert(entradas.map((e) => ({ id_usuario: idUsuario, ...this.colunas(e) })))
      .select('id');

    if (error) return this.falha('Erro ao repetir refeição', error.message, 'Não foi possível repetir a refeição.');
    await this.aposAlteracao();
    return { ok: true, conquistas: await this.conquistas.buscarNovas() };
  }

  async atualizar(id: string, entrada: AlimentoEntrada): Promise<ResultadoOperacao> {
    const invalido = validarAlimentoEntrada(entrada);
    if (invalido) return { ok: false, erro: invalido };

    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const { data, error } = await supabase
      .from('dieta_alimentos')
      .update({ ...this.colunas(entrada), updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('id_usuario', idUsuario)
      .select('id');

    if (error) return this.falha('Erro ao atualizar alimento', error.message, 'Não foi possível salvar as alterações.');
    if (!data?.length) return { ok: false, erro: MSG_SEM_PERMISSAO };
    await this.aposAlteracao();
    return { ok: true, conquistas: await this.conquistas.buscarNovas() };
  }

  async excluir(id: string): Promise<ResultadoOperacao> {
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const { data, error } = await supabase
      .from('dieta_alimentos')
      .delete()
      .eq('id', id)
      .eq('id_usuario', idUsuario)
      .select('id');

    if (error) return this.falha('Erro ao excluir alimento', error.message, 'Não foi possível excluir o alimento.');
    if (!data?.length) return { ok: false, erro: MSG_SEM_PERMISSAO };
    await this.aposAlteracao();
    return { ok: true };
  }

  /** Colunas gravadas (o dono vem só da sessão, nunca da entrada). */
  private colunas(e: AlimentoEntrada) {
    const quantidade = (e.quantidade ?? '').trim();
    const umaCasa = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);
    return {
      tipo_refeicao: e.tipo,
      nome: e.nome.trim(),
      quantidade: quantidade || null,
      calorias: Math.trunc(e.calorias),
      proteinas: umaCasa(e.proteinas),
      carboidratos: umaCasa(e.carboidratos),
      gorduras: umaCasa(e.gorduras),
      data_registro: e.dataRegistro.toISOString(),
      id_catalogo: e.idCatalogo ?? null,
      gramas: e.gramas ?? null,
    };
  }

  /** Recarrega o histórico (sem piscar) e invalida resumo, XP e conquistas (mudam por gatilhos). */
  private async aposAlteracao(): Promise<void> {
    this.resumo.limpar();
    this.gamificacao.limparEstado();
    this.conquistas.limparEstado();
    await this.historico.carregar(true);
  }

  private falha(log: string, detalhe: string, mensagem: string): ResultadoOperacao {
    registrarErro('dieta', log, detalhe);
    if (TABELA_AUSENTE.test(detalhe)) {
      return { ok: false, erro: 'A alimentação ainda não foi ativada no banco (falta rodar o SQL da etapa 08).' };
    }
    if (COLUNA_CATALOGO_AUSENTE.test(detalhe)) return { ok: false, erro: MSG_SQL_09 };
    return { ok: false, erro: mensagem };
  }

  // ─── Leitura ────────────────────────────────────────────────

  private async carregarHistorico(idUsuario: string): Promise<AlimentoRegistro[]> {
    try {
      const linhas = await buscarTodasPaginas<AlimentoRegistro>((de, ate) =>
        supabase
          .from('dieta_alimentos')
          .select(COLUNAS)
          .eq('id_usuario', idUsuario)
          .order('data_registro', { ascending: false })
          .order('id', { ascending: true })
          .range(de, ate),
      );
      return linhas.map((r) => ({
        ...r,
        calorias: Math.max(0, Math.trunc(Number(r.calorias) || 0)),
        proteinas: r.proteinas === null ? null : Number(r.proteinas),
        carboidratos: r.carboidratos === null ? null : Number(r.carboidratos),
        gorduras: r.gorduras === null ? null : Number(r.gorduras),
        id_catalogo: r.id_catalogo ?? null,
        gramas: r.gramas === null || r.gramas === undefined ? null : Number(r.gramas),
      }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (TABELA_AUSENTE.test(msg)) {
        throw new ErroDieta('A alimentação ainda não foi ativada no banco (falta rodar o SQL da etapa 08).');
      }
      if (COLUNA_CATALOGO_AUSENTE.test(msg)) throw new ErroDieta(MSG_SQL_09);
      throw e;
    }
  }

  private async carregarResumo(idUsuario: string): Promise<ResumoAlimentacao> {
    const [registros, perfil] = await Promise.all([
      historicoPronto(this.historico),
      supabase
        .from('dieta_perfil')
        // '*': as colunas de metas variam conforme os SQLs já aplicados.
        .select('*')
        .eq('id_usuario', idUsuario)
        .order('created_at', { ascending: true })
        .limit(1),
    ]);
    // A meta é complementar: sem ela (ou sem a coluna ainda), o card mostra só o consumido.
    if (perfil.error) registrarErro('dieta', 'Erro ao carregar meta de calorias', perfil.error);
    const linha = (perfil.data?.[0] ?? {}) as Record<string, unknown>;
    const positivo = (v: unknown) => {
      const n = Number(v);
      return v !== null && v !== undefined && Number.isFinite(n) && n > 0 ? n : null;
    };
    return {
      ...calcularResumoAlimentacao(registros, positivo(linha['meta_calorias'])),
      metaProteinas: positivo(linha['meta_proteinas_g']),
    };
  }
}
