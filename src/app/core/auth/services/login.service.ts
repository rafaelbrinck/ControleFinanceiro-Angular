import { Injectable, Injector } from '@angular/core';
import { User, UserLogado } from '@app/shared/models/user';
import { ValidacaoService } from './validacao.service';
import { BehaviorSubject } from 'rxjs';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { AlertaService } from '@app/core/services/alerta.service';
import { OrcamentoService } from '@app/core/services/orcamento.service';
import { FamilyService } from '@app/features/contas-casa/services/family.service';
import { BillsService } from '@app/features/contas-casa/services/bills.service';
import { VeiculosService } from '@app/features/veiculos/services/veiculos.service';
import { DadosEmpresaService } from '@app/core/services/dados-empresa.service';
import { registrarErro } from '@app/core/logs/registro-erros';

export type ResultadoPedidoSenha = 'ok' | 'limite' | 'erro';
export type ResultadoNovaSenha = 'ok' | 'mesma' | 'fraca' | 'sem-sessao' | 'erro';

/** Tela que recebe o link do e-mail de recuperação (precisa estar nas Redirect URLs do Supabase). */
export const ROTA_REDEFINIR_SENHA = '/redefinir-senha';

@Injectable({
  providedIn: 'root',
})
export class LoginService {
  public idUserLogadoSubject = new BehaviorSubject<string>('');
  public idUserLogado$ = this.idUserLogadoSubject.asObservable();

  private userSubject = new BehaviorSubject<UserLogado | undefined>(undefined);
  public user$ = this.userSubject.asObservable();
  private restaurandoSessao: Promise<void> | null = null;

  constructor(
    private injector: Injector,
    private validacao: ValidacaoService,
    private alertaService: AlertaService,
  ) {}

  getUserLogado(): string {
    return this.idUserLogadoSubject.getValue();
  }

  setUserLogado(id: string): void {
    this.idUserLogadoSubject.next(id);
  }

  async getUser(): Promise<UserLogado | undefined> {
    const userCache = this.userSubject.getValue();
    if (userCache) return userCache;

    const userId = this.getUserLogado();
    if (!userId) return undefined;

    return this.buscarUsuarioPorId(userId);
  }

  async recarregarUsuario(): Promise<void> {
    const userId = this.getUserLogado();
    if (!userId) {
      return;
    }

    const user = await this.buscarUsuarioPorId(userId);
    this.userSubject.next(user);
  }

  async listar() {
    const { data, error } = await supabase.from('usuarios').select('*');
    if (error) {
      alert(error.message);
      return [error.cause, error.message];
    }
    return data || [];
  }

  async inserir(user: User): Promise<boolean> {
    if (!user.username || !user.password) {
      this.alertaService.info(
        'Obrigatório',
        'Usuário e senha são obrigatórios',
      );
      return false;
    }

    // A checagem de e-mail repetido é feita pelo próprio Supabase Auth: a
    // tabela usuarios não é legível sem login (protege os dados de todos).
    const { data, error: authError } = await supabase.auth.signUp({
      email: user.username,
      password: user.password,
    });

    const jaExiste =
      authError?.code === 'user_already_exists' ||
      (!authError && !!data.user && (data.user.identities?.length ?? 0) === 0);
    if (jaExiste) {
      this.alertaService.erro(
        'Usuário já existe',
        'Este e-mail já tem conta. Use "Entrar" ou outro e-mail.',
      );
      return false;
    }

    if (authError || !data.user) {
      this.alertaService.erro('Erro', 'Erro ao registrar usuário');
      return false;
    }

    const { error } = await supabase.from('usuarios').insert([
      {
        id: data.user?.id,
        username: user.username,
      },
    ]);

    if (error) {
      this.alertaService.erro(
        'Erro ao salvar usuário',
        'Erro ao salvar usuário no banco de dados',
      );
      return false;
    }
    this.insertVendas(data.user?.id!);
    this.alertaService.sucesso(
      'Sucesso',
      'Usuário registrado com sucesso! Verifique seu e-mail.',
    );
    return true;
  }

  async logar(user: User): Promise<boolean> {
    if (!user.username || !user.password) {
      alert('Email e senha são obrigatórios');
      return false;
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: user.username,
      password: user.password!,
    });

    if (error?.code === 'email_not_confirmed') {
      this.alertaService.info(
        'E-mail não confirmado',
        'Por favor, verifique sua caixa de entrada para confirmar seu e-mail.',
      );
      return false;
    }

    if (error || !data.user) {
      this.alertaService.info(
        'Erro de login',
        'E-mail ou senha inválidos. Por favor, tente novamente.',
      );
      return false;
    }

    this.validacao.login(data.session?.access_token || 'token');
    this.setUserLogado(data.user.id);
    this.familyService.limparEstado();
    this.billsService.limparEstado();
    this.veiculosService.limparEstado();
    this.dadosEmpresaService.limparEstado();

    const [usuario] = await Promise.all([
      this.buscarUsuarioPorId(data.user.id),
      this.dadosEmpresaService.carregar(),
    ]);
    this.userSubject.next(usuario);
    this.orcamentoService.limparOrcamento();
    return true;
  }

  /**
   * "Esqueci minha senha": o Supabase manda um e-mail com link para ROTA_REDEFINIR_SENHA.
   * A resposta é a mesma exista ou não a conta (não revela quem tem cadastro).
   */
  async pedirRedefinicaoSenha(email: string): Promise<ResultadoPedidoSenha> {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}${ROTA_REDEFINIR_SENHA}`,
    });
    if (!error) return 'ok';
    if (error.code === 'over_email_send_rate_limit' || error.status === 429) return 'limite';
    registrarErro('acesso', 'Erro ao pedir link de nova senha', error.message);
    return 'erro';
  }

  /** Troca a senha de quem abriu o link de recuperação (a sessão vem do próprio link). */
  async redefinirSenha(novaSenha: string): Promise<ResultadoNovaSenha> {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return 'sem-sessao';
    const { error } = await supabase.auth.updateUser({ password: novaSenha });
    if (!error) return 'ok';
    if (error.code === 'same_password') return 'mesma';
    if (error.code === 'weak_password') return 'fraca';
    if (error.code === 'session_not_found' || error.name === 'AuthSessionMissingError') return 'sem-sessao';
    registrarErro('acesso', 'Erro ao salvar nova senha', error.message);
    return 'erro';
  }

  async restaurarSessao(): Promise<void> {
    if (this.restaurandoSessao) {
      return this.restaurandoSessao;
    }

    this.restaurandoSessao = this.restaurarSessaoInterno();
    await this.restaurandoSessao.finally(() => {
      this.restaurandoSessao = null;
    });
  }

  async logout(): Promise<void> {
    await this.validacao.logout();
    this.setUserLogado('');
    this.userSubject.next(undefined);
    this.orcamentoService.limparOrcamento();
    this.familyService.limparEstado();
    this.billsService.limparEstado();
    this.veiculosService.limparEstado();
    this.dadosEmpresaService.limparEstado();
  }

  async insertVendas(id: string) {
    if (!id) {
      console.error(
        'ID do usuário não fornecido para inserir categoria de vendas.',
      );
      return;
    }
    const { error } = await supabase
      .from('categoria')
      .insert({ nome: 'Vendas', userId: id, tipo: 'Transacao' });
    if (error) {
      console.error('Erro ao inserir categoria de vendas:', error.message);
    }
  }

  async hasActiveSession(): Promise<boolean> {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        console.error('Erro ao validar sessão:', error.message);
        return false;
      }
      return !!data.session;
    } catch (error) {
      console.error('Erro inesperado ao validar sessão:', error);
      return false;
    }
  }

  private get orcamentoService(): OrcamentoService {
    return this.injector.get(OrcamentoService);
  }

  private get familyService(): FamilyService {
    return this.injector.get(FamilyService);
  }

  private get billsService(): BillsService {
    return this.injector.get(BillsService);
  }

  private get veiculosService(): VeiculosService {
    return this.injector.get(VeiculosService);
  }

  private get dadosEmpresaService(): DadosEmpresaService {
    return this.injector.get(DadosEmpresaService);
  }

  private async restaurarSessaoInterno(): Promise<void> {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        console.error('Erro ao restaurar sessão:', error.message);
        this.userSubject.next(undefined);
        this.setUserLogado('');
        this.dadosEmpresaService.limparEstado();
        return;
      }

      const session = data?.session;

      if (!session?.user) {
        this.userSubject.next(undefined);
        this.setUserLogado('');
        this.dadosEmpresaService.limparEstado();
        return;
      }

      this.setUserLogado(session.user.id);
      const [usuario] = await Promise.all([
        this.buscarUsuarioPorId(session.user.id),
        this.dadosEmpresaService.carregar(),
      ]);
      this.userSubject.next(usuario);
    } catch (error) {
      console.error('Erro inesperado ao restaurar sessão:', error);
      this.userSubject.next(undefined);
      this.setUserLogado('');
      this.dadosEmpresaService.limparEstado();
    }
  }

  private async buscarUsuarioPorId(userId: string): Promise<UserLogado | undefined> {
    const { data, error } = await supabase
      .from('usuarios')
      .select('id, username, logo, nome, qrcode_pix')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error('Erro ao buscar usuário logado:', error.message);
      return undefined;
    }

    return data ?? undefined;
  }
}
