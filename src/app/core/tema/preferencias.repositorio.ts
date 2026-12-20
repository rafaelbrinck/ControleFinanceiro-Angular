import { Injectable } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { registrarErro } from '@app/core/logs/registro-erros';

/** Resultado da leitura das cores salvas na conta. */
export type LeituraCores =
  | { tipo: 'ok'; cores: unknown } // a pessoa já tem linha salva
  | { tipo: 'vazio' } // ainda não salvou nada na conta
  | { tipo: 'sem-sessao' }
  | { tipo: 'indisponivel' }; // tabela ainda não criada (SQL perfil/04) ou erro

export type EventoSessao = 'entrou' | 'saiu';

/** Tabela criada por database/perfil/04-preferencias-cores.sql. */
const TABELA = 'preferencias_usuario';

/** Tabela/coluna ainda não existe na API (SQL não rodado). */
function ehTabelaAusente(erro: { code?: string } | null): boolean {
  return erro?.code === 'PGRST205' || erro?.code === '42P01' || erro?.code === 'PGRST204';
}

/**
 * Leitura e gravação das preferências da pessoa logada.
 * O id vem SEMPRE da sessão do Supabase; o banco ainda confere com auth.uid() (RLS).
 */
@Injectable({ providedIn: 'root' })
export class PreferenciasRepositorio {
  private avisouAusente = false;

  async carregarCores(): Promise<LeituraCores> {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) return { tipo: 'sem-sessao' };

    const { data: linha, error } = await supabase
      .from(TABELA)
      .select('cores_areas')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      this.tratarErro('Erro ao carregar as cores das áreas', error);
      return { tipo: 'indisponivel' };
    }
    return linha ? { tipo: 'ok', cores: linha.cores_areas } : { tipo: 'vazio' };
  }

  /** Cria ou atualiza a linha da pessoa. O user_id é preenchido pelo banco. */
  async salvarCores(cores: Record<string, string>): Promise<boolean> {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return false;

    const { error } = await supabase
      .from(TABELA)
      .upsert({ cores_areas: cores }, { onConflict: 'user_id' });

    if (error) {
      this.tratarErro('Erro ao salvar as cores das áreas', error);
      return false;
    }
    return true;
  }

  /** Avisa quando alguém entra (ou já estava logado ao abrir o app) e quando sai. */
  aoMudarSessao(aviso: (evento: EventoSessao) => void): void {
    supabase.auth.onAuthStateChange((evento, sessao) => {
      if ((evento === 'INITIAL_SESSION' || evento === 'SIGNED_IN') && sessao) {
        // Fora do callback do Supabase, para não travar a sessão.
        setTimeout(() => aviso('entrou'));
      } else if (evento === 'SIGNED_OUT') {
        setTimeout(() => aviso('saiu'));
      }
    });
  }

  private tratarErro(acao: string, erro: { code?: string; message?: string }): void {
    if (ehTabelaAusente(erro)) {
      // SQL perfil/04 ainda não rodado: as cores ficam só no aparelho.
      if (!this.avisouAusente) console.info('Cores das áreas: salvando só no aparelho (tabela ainda não criada).');
      this.avisouAusente = true;
      return;
    }
    registrarErro('perfil', acao, erro);
  }
}
