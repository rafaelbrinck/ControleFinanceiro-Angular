import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoginService } from '@app/core/auth/services/login.service';
import { OrcamentoService } from '@app/core/services/orcamento.service';
import { User } from '@app/shared/models/user';
import {
  ModoAcesso,
  SENHA_MINIMA,
  forcaSenha,
  limparEmail,
  modoDaUrl,
  validarCadastro,
  validarEntrada,
  validarPedidoSenha,
} from '../../utils/acesso-utils';

/**
 * Entrar e criar conta na mesma tela. Só o visual mudou: quem fala com o
 * Supabase continua sendo o LoginService (logar / inserir).
 * A futura página de apresentação pode abrir direto no cadastro com /login?modo=cadastro.
 */
@Component({
  selector: 'app-login',
  standalone: true,
  templateUrl: './login.component.html',
})
export class LoginComponent {
  private readonly loginService = inject(LoginService);
  private readonly router = inject(Router);
  private readonly rota = inject(ActivatedRoute);
  private readonly orcamentoService = inject(OrcamentoService);

  readonly modulos = [
    { icone: 'bi-briefcase-fill', nome: 'Negócios', texto: 'Vendas, clientes e orçamentos' },
    { icone: 'bi-house-heart-fill', nome: 'Casa', texto: 'Contas da família e rateio' },
    { icone: 'bi-car-front-fill', nome: 'Veículos', texto: 'Abastecimentos e manutenções' },
    { icone: 'bi-heart-pulse-fill', nome: 'Dieta', texto: 'Peso, refeições e conquistas' },
    { icone: 'bi-clock-history', nome: 'Jornada', texto: 'Ponto e horas trabalhadas' },
  ];
  readonly senhaMinima = SENHA_MINIMA;
  readonly ano = new Date().getFullYear();

  readonly modo = signal<ModoAcesso>(modoDaUrl(this.rota.snapshot.queryParamMap.get('modo')));
  readonly nome = signal('');
  readonly email = signal('');
  readonly senha = signal('');
  readonly confirmacao = signal('');
  readonly verSenha = signal(false);
  readonly carregando = signal(false);
  readonly erro = signal<string | null>(null);
  /** E-mail da conta recém-criada: mostra o aviso para confirmar a caixa de entrada. */
  readonly contaCriada = signal<string | null>(null);
  /** E-mail para onde foi pedido o link de nova senha. */
  readonly linkEnviado = signal<string | null>(null);

  readonly forca = computed(() => forcaSenha(this.senha()));

  trocarModo(modo: ModoAcesso): void {
    if (this.carregando() || this.modo() === modo) return;
    this.modo.set(modo);
    this.erro.set(null);
    this.senha.set('');
    this.confirmacao.set('');
    this.verSenha.set(false);
  }

  /** Atualiza um campo e apaga o erro antigo assim que a pessoa corrige. */
  digitar(campo: 'nome' | 'email' | 'senha' | 'confirmacao', evento: Event): void {
    this[campo].set((evento.target as HTMLInputElement).value);
    if (this.erro()) this.erro.set(null);
  }

  enviar(): void {
    const modo = this.modo();
    if (modo === 'entrar') void this.logar();
    else if (modo === 'cadastro') void this.inserir();
    else void this.pedirLink();
  }

  voltarParaEntrar(): void {
    this.contaCriada.set(null);
    this.linkEnviado.set(null);
    this.trocarModo('entrar');
  }

  private async pedirLink(): Promise<void> {
    if (this.carregando()) return;
    const erro = validarPedidoSenha(this.email());
    this.erro.set(erro);
    if (erro) return;

    this.carregando.set(true);
    try {
      const email = limparEmail(this.email());
      const resultado = await this.loginService.pedirRedefinicaoSenha(email);
      if (resultado === 'ok') {
        this.email.set(email);
        this.linkEnviado.set(email);
      } else if (resultado === 'limite') {
        this.erro.set('Muitos pedidos seguidos. Espere alguns minutos e tente de novo.');
      } else {
        this.erro.set('Não foi possível enviar agora. Confira a internet e tente de novo.');
      }
    } finally {
      this.carregando.set(false);
    }
  }

  private async logar(): Promise<void> {
    if (this.carregando()) return;
    const erro = validarEntrada({ email: this.email(), senha: this.senha() });
    this.erro.set(erro);
    if (erro) return;

    this.carregando.set(true);
    try {
      const usuario = new User();
      usuario.username = limparEmail(this.email());
      usuario.password = this.senha();
      // As mensagens de erro (senha errada, e-mail não confirmado) vêm do LoginService.
      if (await this.loginService.logar(usuario)) {
        this.senha.set('');
        this.orcamentoService.limparOrcamento();
        this.router.navigate(['/hub']);
      }
    } finally {
      this.carregando.set(false);
    }
  }

  private async inserir(): Promise<void> {
    if (this.carregando()) return;
    const dados = { nome: this.nome(), email: this.email(), senha: this.senha(), confirmacao: this.confirmacao() };
    const erro = validarCadastro(dados);
    this.erro.set(erro);
    if (erro) return;

    this.carregando.set(true);
    try {
      const usuario = new User();
      usuario.nome = this.nome().trim();
      usuario.username = limparEmail(this.email());
      usuario.password = this.senha();
      usuario.validaPassword = this.confirmacao();
      // O LoginService já avisa sucesso ou o motivo da falha (ex.: e-mail já cadastrado).
      if (await this.loginService.inserir(usuario)) {
        this.contaCriada.set(usuario.username);
        this.email.set(usuario.username);
        this.nome.set('');
        this.senha.set('');
        this.confirmacao.set('');
      }
    } finally {
      this.carregando.set(false);
    }
  }
}
