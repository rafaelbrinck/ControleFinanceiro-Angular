import { Injectable, signal } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { LoginService } from '@app/core/auth/services/login.service';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { Jornada, TipoJornada } from '@app/shared/models/jornada';
import { registrarErro } from '@app/core/logs/registro-erros';

@Injectable({
  providedIn: 'root',
})
export class JornadaService {
  private registrosSubject = new BehaviorSubject<Jornada[]>([]);
  public registros$: Observable<Jornada[]> =
    this.registrosSubject.asObservable();

  private fetchPromise: Promise<void> | null = null;
  /** A última leitura falhou (a tela mostra "tentar de novo"). */
  readonly falhouCarga = signal(false);

  constructor(private loginService: LoginService) {}

  getRegistrosSnapshot(): Jornada[] {
    return this.registrosSubject.getValue();
  }

  async carregarRegistros(force = false): Promise<void> {
    const userId = this.loginService.getUserLogado();
    if (!userId) return;

    if (!force && this.registrosSubject.getValue().length > 0) return;
    if (this.fetchPromise) return this.fetchPromise;

    this.fetchPromise = this._executarCarga(userId);
    try {
      await this.fetchPromise;
    } finally {
      this.fetchPromise = null;
    }
  }

  private async _executarCarga(userId: string): Promise<void> {
    const { data, error } = await supabase
      .from('controle_jornada')
      .select('*')
      .eq('id_user', userId)
      .order('created_at', { ascending: true });

    if (error || !data) {
      registrarErro('jornada', 'Erro ao carregar jornada', error);
      this.falhouCarga.set(true);
      this.registrosSubject.next([]);
      return;
    }

    this.falhouCarga.set(false);

    this.registrosSubject.next(data as Jornada[]);
  }

  /**
   * Ponto esquecido: registra com o horário escolhido. O dono continua
   * vindo da sessão; o banco só aceita id_user do próprio usuário (RLS).
   */
  async registrarPontoManual(tipo: TipoJornada, quando: Date): Promise<boolean> {
    const userId = this.loginService.getUserLogado();
    if (!userId) return false;

    const { error } = await supabase
      .from('controle_jornada')
      .insert([{ tipo, id_user: userId, created_at: quando.toISOString() }]);

    if (error) {
      registrarErro('jornada', 'Erro ao registrar ponto esquecido', error);
      return false;
    }

    await this.carregarRegistros(true);
    return true;
  }

  async registrarPonto(tipo: TipoJornada): Promise<boolean> {
    const userId = this.loginService.getUserLogado();
    if (!userId) return false;

    const { error } = await supabase.from('controle_jornada').insert([
      {
        tipo,
        id_user: userId,
      },
    ]);

    if (error) {
      registrarErro('jornada', 'Erro ao registrar ponto', error);
      return false;
    }

    // Recarrega sem esvaziar antes (a tela não pisca).
    await this.carregarRegistros(true);
    return true;
  }

  async deletar(id: string): Promise<boolean> {
    const userId = this.loginService.getUserLogado();
    if (!userId) return false;

    const { error } = await supabase
      .from('controle_jornada')
      .delete()
      .eq('id', id)
      .eq('id_user', userId);

    if (error) {
      registrarErro('jornada', 'Erro ao excluir ponto', error);
      return false;
    }

    // Recarrega sem esvaziar antes (a tela não pisca).
    await this.carregarRegistros(true);
    return true;
  }
}
