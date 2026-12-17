import { Injectable, inject } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { AguaRegistro, ResultadoOperacao, ResumoAgua } from '@app/shared/models/dieta';
import { AGUA_META_PADRAO, resumirAguaHoje, validarMetaAgua, validarMlAgua } from '../utils/dieta-agua';
import { DietaConquistasService } from './dieta-conquistas.service';
import { DietaGamificacaoService } from './dieta-gamificacao.service';
import { DietaMetasService } from './dieta-metas.service';
import { ErroDieta, RecursoDieta, obterIdUsuarioAutenticado } from './dieta-recurso';
import { registrarErro } from '@app/core/logs/registro-erros';

const MSG_SESSAO = 'Sua sessão expirou. Entre novamente para continuar.';
const MSG_SEM_PERMISSAO = 'Registro não encontrado ou você não tem permissão para alterá-lo.';
const MSG_SQL_11 = 'O registro de água ainda não foi ativado no banco (falta rodar o SQL 11).';
/** Tabela ou coluna ainda inexistente (SQL 11 não aplicado). */
const FALTA_SQL = /dieta_agua|meta_agua_ml|42P01|42703|PGRST205|PGRST204/;

/** Água de hoje: registros, total e meta diária (dieta_perfil.meta_agua_ml). */
@Injectable({ providedIn: 'root' })
export class DietaAguaService {
  private readonly metas = inject(DietaMetasService);
  private readonly gamificacao = inject(DietaGamificacaoService);
  private readonly conquistas = inject(DietaConquistasService);

  readonly hoje = new RecursoDieta<ResumoAgua>((id) => this.carregarHoje(id), 'Não foi possível carregar a água de hoje.');

  /** Registros das últimas 2 semanas + meta (para o resumo semanal). */
  readonly recentes = new RecursoDieta<{ registros: AguaRegistro[]; metaMl: number }>(
    (id) => this.carregarRecentes(id),
    'Não foi possível carregar a água da semana.',
  );

  limparEstado(): void {
    this.hoje.limpar();
    this.recentes.limpar();
  }

  async adicionar(ml: number): Promise<ResultadoOperacao> {
    const invalido = validarMlAgua(ml);
    if (invalido) return { ok: false, erro: invalido };
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const { error } = await supabase
      .from('dieta_agua')
      .insert({ id_usuario: idUsuario, ml, data_registro: new Date().toISOString() })
      .select('id')
      .single();
    if (error) return this.falha('Erro ao registrar água', error.message, 'Não foi possível registrar a água.');
    return this.concluir();
  }

  /** Remove um registro de hoje (ex.: o último, para desfazer um toque errado). */
  async excluir(id: string): Promise<ResultadoOperacao> {
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };
    const { data, error } = await supabase
      .from('dieta_agua')
      .delete()
      .eq('id', id)
      .eq('id_usuario', idUsuario)
      .select('id');
    if (error) return this.falha('Erro ao excluir água', error.message, 'Não foi possível desfazer o registro.');
    if (!data?.length) return { ok: false, erro: MSG_SEM_PERMISSAO };
    return this.concluir();
  }

  /** Define (ml) ou remove (null, volta ao padrão de 2 L) a meta diária de água. */
  async salvarMeta(ml: number | null): Promise<ResultadoOperacao> {
    if (ml !== null) {
      const invalido = validarMetaAgua(ml);
      if (invalido) return { ok: false, erro: invalido };
    }
    const msg = 'Não foi possível salvar a meta de água.';
    const res = await this.metas.salvarCampoPerfil({ meta_agua_ml: ml }, ml === null, msg);
    if (!res.ok) return FALTA_SQL.test(res.erro) ? { ok: false, erro: MSG_SQL_11 } : res;
    return this.concluir();
  }

  /** XP e conquistas mudam por gatilhos no banco: recarrega e devolve o que foi desbloqueado. */
  private async concluir(): Promise<ResultadoOperacao> {
    // Resumo semanal aberto na mesma tela: atualiza sem voltar ao carregamento.
    if (this.recentes.estado().estado !== 'ocioso') void this.recentes.carregar(true);
    this.gamificacao.limparEstado();
    this.conquistas.limparEstado();
    await this.hoje.carregar(true);
    return { ok: true, conquistas: await this.conquistas.buscarNovas() };
  }

  private async carregarRecentes(idUsuario: string): Promise<{ registros: AguaRegistro[]; metaMl: number }> {
    const agora = new Date();
    const inicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 15);
    const [registros, perfil] = await Promise.all([
      supabase
        .from('dieta_agua')
        .select('id, data_registro, ml')
        .eq('id_usuario', idUsuario)
        .gte('data_registro', inicio.toISOString())
        .order('data_registro', { ascending: false })
        .limit(2000),
      supabase
        .from('dieta_perfil')
        .select('meta_agua_ml')
        .eq('id_usuario', idUsuario)
        .order('created_at', { ascending: true })
        .limit(1),
    ]);
    for (const r of [registros, perfil]) {
      if (r.error) {
        if (FALTA_SQL.test(r.error.message)) throw new ErroDieta(MSG_SQL_11);
        throw new Error(r.error.message);
      }
    }
    const meta = Number((perfil.data?.[0] as { meta_agua_ml: number | null } | undefined)?.meta_agua_ml);
    return {
      registros: (registros.data ?? []) as AguaRegistro[],
      metaMl: Number.isFinite(meta) && meta > 0 ? meta : AGUA_META_PADRAO,
    };
  }

  private async carregarHoje(idUsuario: string): Promise<ResumoAgua> {
    const agora = new Date();
    const inicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
    const [registros, perfil] = await Promise.all([
      supabase
        .from('dieta_agua')
        .select('id, data_registro, ml')
        .eq('id_usuario', idUsuario)
        .gte('data_registro', inicio.toISOString())
        .order('data_registro', { ascending: false })
        .limit(200),
      supabase
        .from('dieta_perfil')
        .select('meta_agua_ml')
        .eq('id_usuario', idUsuario)
        .order('created_at', { ascending: true })
        .limit(1),
    ]);
    for (const r of [registros, perfil]) {
      if (r.error) {
        if (FALTA_SQL.test(r.error.message)) throw new ErroDieta(MSG_SQL_11);
        throw new Error(r.error.message);
      }
    }
    const meta = (perfil.data?.[0] as { meta_agua_ml: number | null } | undefined)?.meta_agua_ml ?? null;
    return resumirAguaHoje((registros.data ?? []) as AguaRegistro[], meta === null ? null : Number(meta), agora);
  }

  private falha(log: string, detalhe: string, mensagem: string): ResultadoOperacao {
    registrarErro('dieta', log, detalhe);
    return { ok: false, erro: FALTA_SQL.test(detalhe) ? MSG_SQL_11 : mensagem };
  }
}
