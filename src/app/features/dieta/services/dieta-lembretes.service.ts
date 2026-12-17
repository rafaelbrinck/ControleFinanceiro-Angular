import { Injectable, inject } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { ResultadoOperacao } from '@app/shared/models/dieta';
import { firstValueFrom, take } from 'rxjs';
import {
  AmbientePush,
  CONFIG_LEMBRETES_PADRAO,
  ConfigLembretes,
  detectarIos,
  mensagemErroLembretes,
  nomeDispositivo,
} from '../utils/dieta-lembretes';
import { ErroDieta, RecursoDieta, obterIdUsuarioAutenticado } from './dieta-recurso';
import { registrarErro } from '@app/core/logs/registro-erros';

const FUNCAO = 'dieta-lembretes';

/**
 * Lembretes por notificação push. O aparelho é registrado pela função
 * dieta_push_registrar (usuário da sessão); o envio acontece no servidor
 * (Edge Function + agendamento), nunca no app.
 */
@Injectable({ providedIn: 'root' })
export class DietaLembretesService {
  private readonly swPush = inject(SwPush);

  readonly config = new RecursoDieta<ConfigLembretes>(
    (id) => this.carregarConfig(id),
    'Não foi possível carregar seus lembretes.',
  );

  limparEstado(): void {
    this.config.limpar();
  }

  ambiente(): AmbientePush {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const standalone =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(display-mode: standalone)').matches || (nav as { standalone?: boolean } | null)?.standalone === true);
    return {
      swAtivo: this.swPush.isEnabled,
      temNotification: typeof Notification !== 'undefined',
      temPushManager: typeof window !== 'undefined' && 'PushManager' in window,
      ios: nav ? detectarIos(nav.userAgent, nav.platform, nav.maxTouchPoints ?? 0) : false,
      instalado: !!standalone,
      permissao: typeof Notification !== 'undefined' ? Notification.permission : null,
    };
  }

  /** Este aparelho tem inscrição ativa no navegador? */
  async inscritoNesteAparelho(): Promise<boolean> {
    if (!this.swPush.isEnabled) return false;
    const sub = await firstValueFrom(this.swPush.subscription.pipe(take(1)));
    return !!sub;
  }

  async ativar(): Promise<ResultadoOperacao> {
    try {
      const idUsuario = await obterIdUsuarioAutenticado();
      if (!idUsuario) return { ok: false, erro: 'Sua sessão expirou. Entre novamente.' };

      const chave = await supabase.functions.invoke<{ chave?: string; erro?: string }>(FUNCAO, { body: { acao: 'chave' } });
      if (chave.error || !chave.data?.chave) {
        return { ok: false, erro: mensagemErroLembretes(chave.data?.erro ?? chave.error?.message ?? 'not found') };
      }

      const sub = await this.swPush.requestSubscription({ serverPublicKey: chave.data.chave });
      const json = sub.toJSON();
      const { error } = await supabase.rpc('dieta_push_registrar', {
        p_endpoint: sub.endpoint,
        p_p256dh: json.keys?.['p256dh'] ?? '',
        p_auth: json.keys?.['auth'] ?? '',
        p_dispositivo: nomeDispositivo(navigator.userAgent),
      });
      if (error) {
        registrarErro('dieta', 'Erro ao registrar aparelho', error);
        return { ok: false, erro: mensagemErroLembretes(error.message) };
      }
      await this.config.carregar(true);
      return { ok: true };
    } catch (e) {
      registrarErro('dieta', 'Erro ao ativar lembretes', e);
      return { ok: false, erro: mensagemErroLembretes((e as Error)?.message ?? String(e)) };
    }
  }

  async desativar(): Promise<ResultadoOperacao> {
    try {
      const sub = this.swPush.isEnabled ? await firstValueFrom(this.swPush.subscription.pipe(take(1))) : null;
      if (sub) {
        const idUsuario = await obterIdUsuarioAutenticado();
        if (idUsuario) {
          const { error } = await supabase
            .from('dieta_push_inscricoes')
            .delete()
            .eq('endpoint', sub.endpoint)
            .eq('id_usuario', idUsuario);
          if (error) registrarErro('dieta', 'Erro ao remover aparelho', error);
        }
        await this.swPush.unsubscribe();
      }
      return { ok: true };
    } catch (e) {
      registrarErro('dieta', 'Erro ao desativar lembretes', e);
      return { ok: false, erro: 'Não foi possível desativar. Tente novamente.' };
    }
  }

  async testar(): Promise<ResultadoOperacao> {
    const { data, error } = await supabase.functions.invoke<{ enviados?: number; erro?: string }>(FUNCAO, {
      body: { acao: 'teste' },
    });
    if (error || data?.erro) return { ok: false, erro: mensagemErroLembretes(data?.erro ?? error?.message) };
    if (!data?.enviados) return { ok: false, erro: 'Nenhum aparelho recebeu. Desative e ative os lembretes de novo.' };
    return { ok: true };
  }

  async salvarConfig(c: ConfigLembretes): Promise<ResultadoOperacao> {
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: 'Sua sessão expirou. Entre novamente.' };
    const { error } = await supabase.from('dieta_lembretes_config').upsert(
      {
        id_usuario: idUsuario,
        agua: c.agua,
        refeicoes: c.refeicoes,
        peso: c.peso,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id_usuario' },
    );
    if (error) {
      registrarErro('dieta', 'Erro ao salvar lembretes', error);
      return { ok: false, erro: mensagemErroLembretes(error.message) };
    }
    await this.config.carregar(true);
    return { ok: true };
  }

  private async carregarConfig(idUsuario: string): Promise<ConfigLembretes> {
    const { data, error } = await supabase
      .from('dieta_lembretes_config')
      .select('agua, refeicoes, peso')
      .eq('id_usuario', idUsuario)
      .maybeSingle();
    if (error) throw new ErroDieta(mensagemErroLembretes(error.message));
    if (!data) return { ...CONFIG_LEMBRETES_PADRAO };
    return { agua: data.agua !== false, refeicoes: data.refeicoes !== false, peso: data.peso !== false };
  }
}
