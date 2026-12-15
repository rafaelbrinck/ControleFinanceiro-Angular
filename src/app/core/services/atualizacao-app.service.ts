import { DestroyRef, Injectable, NgZone, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationError, NavigationStart, Router } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';

/** De quanto em quanto tempo procurar versão nova com o app em uso. */
const INTERVALO_VERIFICACAO_MS = 30 * 60 * 1000;
/** Ao voltar para o app, não verifica de novo se verificou há menos que isso. */
const INTERVALO_MINIMO_MS = 5 * 60 * 1000;
/** Evita recarregar em loop (ex.: deploy quebrado). */
const JANELA_ANTI_LOOP_MS = 60 * 1000;

const CHAVE_ATUALIZADO = 'app:atualizado';
const CHAVE_ULTIMO_RELOAD = 'app:ultimo-reload';

/**
 * Erro típico de quando a tela pede um arquivo da versão anterior que já não
 * existe no servidor (acontece depois de um deploy). Exportado para testes.
 */
export function ehErroDeVersaoAntiga(erro: unknown): boolean {
  const msg = erro instanceof Error ? `${erro.name} ${erro.message}` : String(erro ?? '');
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    msg,
  );
}

/**
 * Atualização silenciosa do PWA.
 *
 * - Procura versão nova ao abrir, ao voltar para o app e a cada 30 min em uso.
 * - A versão nova é baixada em segundo plano e aplicada na PRÓXIMA TROCA DE TELA
 *   (carregamento completo da tela de destino), nunca no meio de um formulário.
 * - Se o app ficar num estado quebrado (arquivo antigo removido), recarrega sozinho.
 * - Depois de atualizar, `atualizadoAgora` fica true para mostrar um aviso discreto.
 */
@Injectable({ providedIn: 'root' })
export class AtualizacaoAppService {
  private readonly sw = inject(SwUpdate);
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  /** Versão nova baixada e pronta para ser aplicada. */
  private pendente = false;
  private ultimaVerificacao = 0;
  private iniciado = false;

  /** O app acabou de ser atualizado (para o aviso "App atualizado"). */
  readonly atualizadoAgora = signal(false);

  iniciar(): void {
    if (this.iniciado) return;
    this.iniciado = true;

    this.verificarSeAcabouDeAtualizar();
    this.tratarErrosDeVersaoAntiga();

    if (!this.sw.isEnabled) return;

    this.sw.versionUpdates.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((evt) => {
      if (evt.type === 'VERSION_READY') this.pendente = true;
      if (evt.type === 'VERSION_INSTALLATION_FAILED') {
        console.warn('Falha ao baixar nova versão do app:', evt.error);
      }
    });

    // Estado irrecuperável: a versão em cache não consegue mais funcionar.
    this.sw.unrecoverable.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((evt) => {
      console.warn('App em estado irrecuperável, recarregando:', evt.reason);
      this.recarregar();
    });

    // Aplica a versão nova na troca de tela: carrega a tela de destino já atualizada.
    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((evt) => {
      if (evt instanceof NavigationStart && this.pendente && evt.navigationTrigger !== 'popstate') {
        this.recarregar(evt.url);
      }
    });

    // Timers e eventos fora do Angular: não atrapalham a estabilidade do app
    // (o service worker só é registrado quando o app fica estável).
    this.zone.runOutsideAngular(() => {
      const aoVoltar = () => {
        if (document.visibilityState === 'visible') void this.verificar();
      };
      document.addEventListener('visibilitychange', aoVoltar);
      const timer = setInterval(() => {
        if (document.visibilityState === 'visible') void this.verificar(true);
      }, INTERVALO_VERIFICACAO_MS);
      this.destroyRef.onDestroy(() => {
        document.removeEventListener('visibilitychange', aoVoltar);
        clearInterval(timer);
      });
    });
  }

  private async verificar(forcar = false): Promise<void> {
    const agora = Date.now();
    if (this.pendente || (!forcar && agora - this.ultimaVerificacao < INTERVALO_MINIMO_MS)) return;
    this.ultimaVerificacao = agora;
    try {
      await this.sw.checkForUpdate();
    } catch {
      // Sem internet ou service worker ainda não registrado: tenta na próxima.
    }
  }

  /** Lazy route da versão anterior que não existe mais → carrega a tela de novo. */
  private tratarErrosDeVersaoAntiga(): void {
    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((evt) => {
      if (evt instanceof NavigationError && ehErroDeVersaoAntiga(evt.error)) {
        this.recarregar(evt.url);
      }
    });
  }

  private recarregar(url?: string): void {
    try {
      const ultimo = Number(sessionStorage.getItem(CHAVE_ULTIMO_RELOAD) ?? 0);
      if (Date.now() - ultimo < JANELA_ANTI_LOOP_MS) return;
      sessionStorage.setItem(CHAVE_ULTIMO_RELOAD, String(Date.now()));
      sessionStorage.setItem(CHAVE_ATUALIZADO, '1');
    } catch {
      // sessionStorage indisponível (modo privado): segue sem o aviso.
    }
    if (url) window.location.assign(url);
    else window.location.reload();
  }

  private verificarSeAcabouDeAtualizar(): void {
    try {
      if (sessionStorage.getItem(CHAVE_ATUALIZADO) === '1') {
        sessionStorage.removeItem(CHAVE_ATUALIZADO);
        this.atualizadoAgora.set(true);
      }
    } catch {
      // ignora
    }
  }
}
