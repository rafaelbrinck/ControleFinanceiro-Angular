import { Injectable } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import {
  ConquistaCatalogo,
  ConquistaNova,
  DietaConquistaDesbloqueada,
} from '@app/shared/models/dieta';
import { RecursoDieta, obterIdUsuarioAutenticado } from './dieta-recurso';

const LIMITE_RECENTES = 3;
/** Janela para identificar desbloqueios causados pela operação que acabou de terminar. */
const JANELA_NOVAS_MS = 2 * 60 * 1000;

/** Conquistas do usuário. Somente leitura: o desbloqueio é feito no banco. */
@Injectable({ providedIn: 'root' })
export class DietaConquistasService {
  readonly recentes = new RecursoDieta<DietaConquistaDesbloqueada[]>(
    (id) => this.carregarRecentes(id),
    'Não foi possível carregar suas conquistas.',
  );

  /** Catálogo completo (ativas) com o status de cada uma para o usuário. */
  readonly catalogo = new RecursoDieta<ConquistaCatalogo[]>(
    (id) => this.carregarCatalogo(id),
    'Não foi possível carregar o catálogo de conquistas.',
  );

  /** Desbloqueios já avisados nesta sessão (evita repetir o aviso). */
  private readonly anunciadas = new Set<string>();

  limparEstado(): void {
    this.recentes.limpar();
    this.catalogo.limpar();
  }

  /**
   * Conquistas desbloqueadas há instantes (pelos gatilhos do banco) e ainda não
   * avisadas. Falha silenciosa: o aviso é um bônus, nunca bloqueia a operação.
   */
  async buscarNovas(): Promise<ConquistaNova[]> {
    try {
      const idUsuario = await obterIdUsuarioAutenticado();
      if (!idUsuario) return [];
      const desde = new Date(Date.now() - JANELA_NOVAS_MS).toISOString();
      const { data, error } = await supabase
        .from('dieta_usuario_conquistas')
        .select('id, conquista:dieta_conquistas(nome, xp_recompensa)')
        .eq('id_usuario', idUsuario)
        .gte('desbloqueada_em', desde);
      if (error || !data) return [];

      const novas: ConquistaNova[] = [];
      for (const linha of data as unknown as { id: string; conquista: { nome: string; xp_recompensa: number | null } | null }[]) {
        if (this.anunciadas.has(linha.id) || !linha.conquista) continue;
        this.anunciadas.add(linha.id);
        novas.push({ nome: linha.conquista.nome, xp: Number(linha.conquista.xp_recompensa) || 0 });
      }
      return novas;
    } catch {
      return [];
    }
  }

  private async carregarRecentes(idUsuario: string): Promise<DietaConquistaDesbloqueada[]> {
    const { data, error } = await supabase
      .from('dieta_usuario_conquistas')
      .select('id, desbloqueada_em, conquista:dieta_conquistas(nome, descricao, icone, xp_recompensa)')
      .eq('id_usuario', idUsuario)
      .order('desbloqueada_em', { ascending: false })
      .limit(LIMITE_RECENTES);

    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as DietaConquistaDesbloqueada[];
  }

  private async carregarCatalogo(idUsuario: string): Promise<ConquistaCatalogo[]> {
    const [catalogo, minhas] = await Promise.all([
      supabase
        .from('dieta_conquistas')
        .select('id, codigo, nome, descricao, icone, xp_recompensa, categoria, ativa')
        .order('xp_recompensa', { ascending: true }),
      supabase
        .from('dieta_usuario_conquistas')
        .select('id_conquista, desbloqueada_em')
        .eq('id_usuario', idUsuario),
    ]);
    if (catalogo.error) throw new Error(catalogo.error.message);
    if (minhas.error) throw new Error(minhas.error.message);

    const desbloqueio = new Map<string, string>();
    for (const m of (minhas.data ?? []) as { id_conquista: string; desbloqueada_em: string }[]) {
      desbloqueio.set(m.id_conquista, m.desbloqueada_em);
    }

    return ((catalogo.data ?? []) as (Omit<ConquistaCatalogo, 'desbloqueada_em'> & { ativa: boolean | null })[])
      // Conquistas desativadas só aparecem para quem já as tinha.
      .filter((c) => c.ativa !== false || desbloqueio.has(c.id))
      .map(({ ativa: _ativa, ...c }) => ({ ...c, desbloqueada_em: desbloqueio.get(c.id) ?? null }));
  }
}
