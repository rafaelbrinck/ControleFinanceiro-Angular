import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { LoginService } from '@app/core/auth/services/login.service';
import { SENHA_MINIMA, forcaSenha, linkDeRecuperacaoComErro, validarNovaSenha } from '../../utils/acesso-utils';

type Estado = 'conferindo' | 'pronto' | 'invalido' | 'feito';

/**
 * Destino do link "Esqueci minha senha". O Supabase lê o token do próprio link
 * e abre uma sessão de recuperação; aqui a pessoa só escolhe a senha nova.
 */
@Component({
  selector: 'app-redefinir-senha',
  standalone: true,
  template: `
    <div class="acesso">
      <header class="ac-marca">
        <div class="ac-logo">
          <img src="icons/icon-192x192.png" alt="" width="40" height="40" />
          <span>My Hub</span>
        </div>
        <h1 class="ac-chamada">Vamos criar uma senha nova.</h1>
        <p class="ac-sub">Depois é só entrar normalmente com ela.</p>
      </header>

      <main class="ac-painel">
        <div class="ac-cartao">
          @switch (estado()) {
            @case ('conferindo') {
              <div class="text-center py-4" aria-live="polite">
                <span class="spinner-border text-primary" aria-hidden="true"></span>
                <p class="ac-texto mt-3 mb-0">Conferindo o link...</p>
              </div>
            }
            @case ('invalido') {
              <section class="ac-ok ac-anima">
                <div class="ac-ok-icone ac-ok-icone--alerta"><i class="bi bi-link-45deg" aria-hidden="true"></i></div>
                <h2 class="ac-titulo">Link inválido ou expirado</h2>
                <p class="ac-texto">O link do e-mail vale por pouco tempo e só pode ser usado uma vez. Peça um novo e use o mais recente.</p>
                <button type="button" class="ac-botao" (click)="pedirOutro()">Pedir novo link <i class="bi bi-arrow-right" aria-hidden="true"></i></button>
                <p class="ac-troca mb-0"><button type="button" class="ac-link" (click)="irParaLogin()">Voltar para o login</button></p>
              </section>
            }
            @case ('feito') {
              <section class="ac-ok ac-anima" aria-live="polite">
                <div class="ac-ok-icone"><i class="bi bi-shield-check" aria-hidden="true"></i></div>
                <h2 class="ac-titulo">Senha alterada!</h2>
                <p class="ac-texto">Pronto. Nas próximas vezes, entre com a senha nova.</p>
                <button type="button" class="ac-botao" (click)="irParaHub()">Continuar para o My Hub <i class="bi bi-arrow-right" aria-hidden="true"></i></button>
              </section>
            }
            @default {
              <form class="ac-anima" (submit)="$event.preventDefault(); salvar()" novalidate>
                <h2 class="ac-titulo">Nova senha</h2>
                <p class="ac-texto">Use pelo menos {{ senhaMinima }} caracteres. Misturar letras, números e símbolos deixa mais segura.</p>

                <div class="ac-campo">
                  <label class="ac-rotulo" for="rsSenha">Nova senha</label>
                  <div class="ac-entrada">
                    <i class="bi bi-lock" aria-hidden="true"></i>
                    <input id="rsSenha" [type]="verSenha() ? 'text' : 'password'" autocomplete="new-password" placeholder="Mínimo de {{ senhaMinima }} caracteres"
                      [value]="senha()" (input)="digitar('senha', $event)" [disabled]="salvando()" />
                    <button type="button" class="ac-olho" (click)="verSenha.set(!verSenha())"
                      [attr.aria-label]="verSenha() ? 'Esconder senha' : 'Mostrar senha'" [attr.aria-pressed]="verSenha()">
                      <i class="bi" [class.bi-eye]="!verSenha()" [class.bi-eye-slash]="verSenha()" aria-hidden="true"></i>
                    </button>
                  </div>
                  @if (forca().nivel > 0) {
                    <div class="ac-forca" [attr.data-nivel]="forca().nivel" aria-hidden="true"><span></span><span></span><span></span></div>
                    <p class="ac-dica" aria-live="polite">Senha {{ forca().texto.charAt(0).toLowerCase() + forca().texto.slice(1) }}</p>
                  }
                </div>

                <div class="ac-campo">
                  <label class="ac-rotulo" for="rsConfirma">Confirme a nova senha</label>
                  <div class="ac-entrada">
                    <i class="bi bi-shield-lock" aria-hidden="true"></i>
                    <input id="rsConfirma" [type]="verSenha() ? 'text' : 'password'" autocomplete="new-password" placeholder="Repita a senha"
                      [value]="confirmacao()" (input)="digitar('confirmacao', $event)" [disabled]="salvando()" />
                    @if (confirmacao() && confirmacao() === senha()) {
                      <i class="bi bi-check-circle-fill text-success me-3" aria-label="Senhas iguais"></i>
                    }
                  </div>
                </div>

                @if (erro(); as e) {
                  <p class="ac-erro" role="alert"><i class="bi bi-exclamation-circle-fill" aria-hidden="true"></i> {{ e }}</p>
                }

                <button type="submit" class="ac-botao" [disabled]="salvando()">
                  @if (salvando()) {
                    <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> Salvando...
                  } @else {
                    Salvar nova senha <i class="bi bi-check2" aria-hidden="true"></i>
                  }
                </button>
              </form>
            }
          }
        </div>
        <p class="ac-rodape">© {{ ano }} My Hub</p>
      </main>
    </div>
  `,
})
export class RedefinirSenhaComponent implements OnInit {
  private readonly loginService = inject(LoginService);
  private readonly router = inject(Router);

  /** Lido já na criação: o Supabase limpa o endereço depois de ler o link. */
  private readonly linkComErro =
    typeof window !== 'undefined' && linkDeRecuperacaoComErro(window.location.hash, window.location.search);

  readonly senhaMinima = SENHA_MINIMA;
  readonly ano = new Date().getFullYear();
  readonly estado = signal<Estado>('conferindo');
  readonly senha = signal('');
  readonly confirmacao = signal('');
  readonly verSenha = signal(false);
  readonly salvando = signal(false);
  readonly erro = signal<string | null>(null);
  readonly forca = computed(() => forcaSenha(this.senha()));

  async ngOnInit(): Promise<void> {
    // A sessão de recuperação só existe se o link do e-mail for válido.
    const temSessao = !this.linkComErro && (await this.loginService.hasActiveSession());
    this.estado.set(temSessao ? 'pronto' : 'invalido');
  }

  digitar(campo: 'senha' | 'confirmacao', evento: Event): void {
    this[campo].set((evento.target as HTMLInputElement).value);
    if (this.erro()) this.erro.set(null);
  }

  async salvar(): Promise<void> {
    if (this.salvando()) return;
    const erro = validarNovaSenha(this.senha(), this.confirmacao());
    this.erro.set(erro);
    if (erro) return;

    this.salvando.set(true);
    try {
      const resultado = await this.loginService.redefinirSenha(this.senha());
      switch (resultado) {
        case 'ok':
          this.senha.set('');
          this.confirmacao.set('');
          this.estado.set('feito');
          break;
        case 'mesma':
          this.erro.set('A senha nova precisa ser diferente da antiga.');
          break;
        case 'fraca':
          this.erro.set('Essa senha é fraca demais. Misture letras, números e símbolos.');
          break;
        case 'sem-sessao':
          this.estado.set('invalido');
          break;
        default:
          this.erro.set('Não foi possível salvar agora. Confira a internet e tente de novo.');
      }
    } finally {
      this.salvando.set(false);
    }
  }

  async irParaHub(): Promise<void> {
    await this.loginService.restaurarSessao();
    this.router.navigate(['/hub']);
  }

  /** Sai da sessão de recuperação (se houver) antes de voltar ao login, senão o login manda direto ao Hub. */
  async irParaLogin(modo?: 'recuperar'): Promise<void> {
    if (await this.loginService.hasActiveSession()) await this.loginService.logout();
    this.router.navigate(['/login'], modo ? { queryParams: { modo } } : {});
  }

  pedirOutro(): void {
    void this.irParaLogin('recuperar');
  }
}
