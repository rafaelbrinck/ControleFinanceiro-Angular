import { Injectable, inject } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import {
  DietaMeta,
  ProgressoMeta,
  ResultadoOperacao,
  ResumoExercicios,
  ResumoPeso,
  PerfilCalculo,
} from '@app/shared/models/dieta';
import { chaveDiaLocal } from '../utils/dieta-datas';
import {
  TIPOS_META_SEMANAL,
  ehTipoMetaSemanal,
  validarMetaSemanal,
  validarPesoMeta,
} from '../utils/dieta-metas';
import { validarMetaCalorias } from '../utils/dieta-alimentacao';
import { DietaAlimentacaoService } from './dieta-alimentacao.service';
import { DietaConquistasService } from './dieta-conquistas.service';
import { DietaGamificacaoService } from './dieta-gamificacao.service';
import { DietaPesoService } from './dieta-peso.service';
import { RecursoDieta, obterIdUsuarioAutenticado } from './dieta-recurso';
import { registrarErro } from '@app/core/logs/registro-erros';

export { TIPOS_META_SEMANAL } from '../utils/dieta-metas';

const COLUNAS = 'id, tipo, titulo, descricao, valor_alvo, unidade, ativa, data_inicio, data_fim';
const MSG_SESSAO = 'Sua sessão expirou. Entre novamente para continuar.';
const MSG_SEM_PERMISSAO = 'Meta não encontrada ou você não tem permissão para alterá-la.';

@Injectable({ providedIn: 'root' })
export class DietaMetasService {
  private readonly pesoService = inject(DietaPesoService);
  private readonly gamificacao = inject(DietaGamificacaoService);
  private readonly conquistas = inject(DietaConquistasService);
  private readonly alimentacao = inject(DietaAlimentacaoService);

  /** Metas ativas e vigentes hoje. O progresso é sempre calculado, nunca lido do banco. */
  readonly ativas = new RecursoDieta<DietaMeta[]>(
    (id) => this.carregarAtivas(id),
    'Não foi possível carregar suas metas.',
  );

  limparEstado(): void {
    this.ativas.limpar();
  }

  // ─── Metas semanais (dieta_metas) ──────────────────────────

  /** Cria uma meta semanal. Só pode haver uma meta ativa de cada tipo. */
  async criar(tipo: string, valor: number): Promise<ResultadoOperacao> {
    const invalido = validarMetaSemanal(tipo, valor);
    if (invalido || !ehTipoMetaSemanal(tipo)) return { ok: false, erro: invalido ?? 'Tipo inválido.' };

    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const existente = await supabase
      .from('dieta_metas')
      .select('id')
      .eq('id_usuario', idUsuario)
      .eq('tipo', tipo)
      .eq('ativa', true)
      .limit(1);
    if (existente.error) return this.falha('Erro ao verificar metas', existente.error.message, 'Não foi possível criar a meta.');
    if (existente.data?.length) {
      return { ok: false, erro: 'Você já tem uma meta ativa desse tipo. Edite a meta existente.' };
    }

    const def = TIPOS_META_SEMANAL[tipo];
    const { error } = await supabase
      .from('dieta_metas')
      .insert({
        id_usuario: idUsuario,
        tipo,
        titulo: def.titulo(valor),
        valor_alvo: valor,
        unidade: def.unidade,
        ativa: true,
        data_inicio: chaveDiaLocal(new Date()),
      })
      .select('id')
      .single();

    if (error) return this.falha('Erro ao criar meta', error.message, 'Não foi possível criar a meta.');
    await this.ativas.carregar(true);
    return this.concluir();
  }

  /** Altera o valor alvo de uma meta semanal ativa (o título acompanha o valor). */
  async atualizar(meta: DietaMeta, valor: number): Promise<ResultadoOperacao> {
    const invalido = validarMetaSemanal(meta.tipo, valor);
    if (invalido || !ehTipoMetaSemanal(meta.tipo)) return { ok: false, erro: invalido ?? 'Tipo inválido.' };

    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const def = TIPOS_META_SEMANAL[meta.tipo];
    const { data, error } = await supabase
      .from('dieta_metas')
      .update({
        valor_alvo: valor,
        titulo: def.titulo(valor),
        unidade: def.unidade,
        updated_at: new Date().toISOString(),
      })
      .eq('id', meta.id)
      .eq('id_usuario', idUsuario)
      .select('id');

    if (error) return this.falha('Erro ao atualizar meta', error.message, 'Não foi possível salvar a meta.');
    if (!data?.length) return { ok: false, erro: MSG_SEM_PERMISSAO };
    await this.ativas.carregar(true);
    return this.concluir();
  }

  /** Encerra a meta (ativa = false, data_fim = hoje). O registro é preservado. */
  async desativar(meta: DietaMeta): Promise<ResultadoOperacao> {
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const { data, error } = await supabase
      .from('dieta_metas')
      .update({ ativa: false, data_fim: chaveDiaLocal(new Date()), updated_at: new Date().toISOString() })
      .eq('id', meta.id)
      .eq('id_usuario', idUsuario)
      .select('id');

    if (error) return this.falha('Erro ao encerrar meta', error.message, 'Não foi possível encerrar a meta.');
    if (!data?.length) return { ok: false, erro: MSG_SEM_PERMISSAO };
    await this.ativas.carregar(true);
    return this.concluir();
  }

  // ─── Meta de peso (dieta_perfil.peso_meta) ─────────────────

  /** Define (valor) ou remove (null) a meta de peso do perfil do usuário. */
  async salvarPesoMeta(valor: number | null): Promise<ResultadoOperacao> {
    if (valor !== null) {
      const invalido = validarPesoMeta(valor);
      if (invalido) return { ok: false, erro: invalido };
    }
    const msg = valor === null ? 'Não foi possível remover a meta de peso.' : 'Não foi possível salvar a meta de peso.';
    const res = await this.salvarNoPerfil({ peso_meta: valor }, valor === null, msg);
    if (!res.ok) return res;
    // O resumo de peso lê a meta do perfil; o histórico em cache é reaproveitado.
    await this.pesoService.resumo.carregar(true);
    return this.concluir();
  }

  /** Define (valor) ou remove (null) a meta diária de calorias (dieta_perfil.meta_calorias). */
  async salvarMetaCalorias(valor: number | null): Promise<ResultadoOperacao> {
    if (valor !== null) {
      const invalido = validarMetaCalorias(valor);
      if (invalido) return { ok: false, erro: invalido };
    }
    const msg = valor === null ? 'Não foi possível remover a meta de calorias.' : 'Não foi possível salvar a meta de calorias.';
    const res = await this.salvarNoPerfil({ meta_calorias: valor }, valor === null, msg);
    if (!res.ok) return res;
    await this.alimentacao.resumo.carregar(true);
    return this.concluir();
  }

  /** Dados da calculadora salvos no perfil (vazios se ainda não preenchidos ou sem o SQL 12). */
  async carregarPerfilCalculo(): Promise<PerfilCalculo> {
    const vazio: PerfilCalculo = {
      sexo: null, dataNascimento: null, alturaCm: null, nivelAtividade: null, objetivo: null, metaProteinas: null,
    };
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return vazio;
    const { data, error } = await supabase
      .from('dieta_perfil')
      .select('*')
      .eq('id_usuario', idUsuario)
      .order('created_at', { ascending: true })
      .limit(1);
    if (error) {
      registrarErro('dieta', 'Erro ao ler perfil', error);
      return vazio;
    }
    const l = (data?.[0] ?? {}) as Record<string, unknown>;
    const num = (v: unknown) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
    const sexo = l['sexo_biologico'];
    return {
      sexo: sexo === 'M' || sexo === 'F' ? sexo : null,
      dataNascimento: typeof l['data_nascimento'] === 'string' ? (l['data_nascimento'] as string).slice(0, 10) : null,
      alturaCm: num(l['altura_cm']),
      nivelAtividade: typeof l['nivel_atividade'] === 'string' ? (l['nivel_atividade'] as string) : null,
      objetivo: typeof l['objetivo_meta'] === 'string' ? (l['objetivo_meta'] as string) : null,
      metaProteinas: num(l['meta_proteinas_g']),
    };
  }

  /** Salva os dados da calculadora e as metas sugeridas (calorias e proteína). */
  async salvarCalculo(
    dados: { sexo: string; dataNascimento: string; alturaCm: number; nivel: string; objetivo: string },
    metaCalorias: number,
    metaProteinas: number,
  ): Promise<ResultadoOperacao> {
    const invalido = validarMetaCalorias(metaCalorias);
    if (invalido) return { ok: false, erro: invalido };
    const res = await this.salvarNoPerfil(
      {
        sexo_biologico: dados.sexo,
        data_nascimento: dados.dataNascimento,
        altura_cm: Math.round(dados.alturaCm),
        nivel_atividade: dados.nivel,
        objetivo_meta: dados.objetivo,
        meta_calorias: metaCalorias,
        meta_proteinas_g: metaProteinas,
      },
      false,
      'Não foi possível salvar. Confira se o SQL 12 já foi aplicado no banco.',
    );
    if (!res.ok) return res;
    await this.alimentacao.resumo.carregar(true);
    return this.concluir();
  }

  /**
   * Grava campos do perfil para outros serviços (ex.: meta de água), sem invalidar
   * caches de metas — quem chama recarrega o que precisa.
   */
  salvarCampoPerfil(campos: Record<string, number | string | null>, remocao: boolean, msg: string): Promise<ResultadoOperacao> {
    return this.salvarNoPerfil(campos, remocao, msg);
  }

  /**
   * Atualiza o perfil do usuário (o mais antigo, mesmo critério da leitura) ou cria
   * um, quando não existe. `remocao` evita criar perfil só para gravar nulo.
   */
  private async salvarNoPerfil(
    campos: Record<string, number | string | null>,
    remocao: boolean,
    msg: string,
  ): Promise<ResultadoOperacao> {
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const perfil = await supabase
      .from('dieta_perfil')
      .select('id')
      .eq('id_usuario', idUsuario)
      .order('created_at', { ascending: true })
      .limit(1);
    if (perfil.error) return this.falha('Erro ao ler perfil', perfil.error.message, msg);

    const idPerfil = perfil.data?.[0]?.id as string | undefined;
    if (idPerfil) {
      const { data, error } = await supabase
        .from('dieta_perfil')
        .update({ ...campos, updated_at: new Date().toISOString() })
        .eq('id', idPerfil)
        .eq('id_usuario', idUsuario)
        .select('id');
      if (error) return this.falha('Erro ao atualizar perfil', error.message, msg);
      if (!data?.length) return { ok: false, erro: MSG_SEM_PERMISSAO };
    } else if (!remocao) {
      const { error } = await supabase
        .from('dieta_perfil')
        .insert({ id_usuario: idUsuario, ...campos })
        .select('id')
        .single();
      if (error) return this.falha('Erro ao criar perfil', error.message, msg);
    }
    return { ok: true };
  }

  /**
   * Metas e perfil disparam gatilhos de conquistas e XP de meta no banco:
   * invalida esses dados e devolve o que foi desbloqueado agora.
   */
  private async concluir(): Promise<ResultadoOperacao> {
    this.gamificacao.limparEstado();
    this.conquistas.limparEstado();
    return { ok: true, conquistas: await this.conquistas.buscarNovas() };
  }

  private falha(log: string, detalhe: string, mensagem: string): ResultadoOperacao {
    registrarErro('dieta', log, detalhe);
    return { ok: false, erro: mensagem };
  }

  private async carregarAtivas(idUsuario: string): Promise<DietaMeta[]> {
    const { data, error } = await supabase
      .from('dieta_metas')
      .select(COLUNAS)
      .eq('id_usuario', idUsuario)
      .eq('ativa', true)
      .order('created_at', { ascending: true });

    if (error) throw new Error(error.message);

    const hoje = chaveDiaLocal(new Date());
    return ((data ?? []) as DietaMeta[]).filter(
      (m) => (!m.data_inicio || m.data_inicio <= hoje) && (!m.data_fim || m.data_fim >= hoje),
    );
  }
}

/**
 * Progresso das metas a partir dos resumos reais.
 * Quando a fonte de dados de uma meta não está disponível (carregando ou com erro),
 * `atual` fica nulo — nunca é substituído por zero.
 */
export function calcularProgressoMetas(
  metas: DietaMeta[],
  exercicios: ResumoExercicios | null,
  peso: ResumoPeso | null,
): ProgressoMeta[] {
  return metas.map((meta) => {
    const def = ehTipoMetaSemanal(meta.tipo) ? TIPOS_META_SEMANAL[meta.tipo] : null;
    const alvo = Number(meta.valor_alvo) || 0;
    let atual: number | null = null;

    if (def) {
      if (def.fonte === 'exercicio' && exercicios) {
        atual =
          meta.tipo === 'minutos_semana'
            ? Math.floor(exercicios.segundosSemana / 60)
            : meta.tipo === 'sessoes_semana'
              ? exercicios.sessoesSemana
              : exercicios.diasAtivosSemana.length;
      } else if (def.fonte === 'peso' && peso) {
        atual = peso.pesagensSemana;
      }
    }

    const percentual = atual !== null && alvo > 0 ? Math.min(100, Math.round((atual / alvo) * 100)) : 0;

    return {
      meta,
      atual,
      unidade: def?.unidade ?? meta.unidade ?? '',
      percentual,
      concluida: atual !== null && alvo > 0 && atual >= alvo,
      suportada: !!def,
    };
  });
}
