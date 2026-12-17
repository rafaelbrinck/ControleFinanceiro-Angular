import { Injectable } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { ResultadoOperacao } from '@app/shared/models/dieta';
import {
  PREFERENCIAS_PADRAO,
  PainelDupla,
  PreferenciasDupla,
  lerPainelDupla,
  mensagemErroDupla,
  normalizarCodigo,
  validarApelido,
  validarCodigo,
} from '../utils/dieta-dupla';
import { ErroDieta, RecursoDieta, obterIdUsuarioAutenticado } from './dieta-recurso';
import { registrarErro } from '@app/core/logs/registro-erros';

/**
 * Modo casal. Tudo passa pelas funções do banco (SQL 13), que usam o usuário da
 * sessão (auth.uid()); o app nunca envia id de usuário. O par só recebe um resumo,
 * conforme o que cada um escolheu compartilhar.
 */
@Injectable({ providedIn: 'root' })
export class DietaDuplaService {
  readonly painel = new RecursoDieta<PainelDupla>(() => this.carregarPainel(), 'Não foi possível carregar a dupla.');
  readonly preferencias = new RecursoDieta<PreferenciasDupla>(
    (id) => this.carregarPreferencias(id),
    'Não foi possível carregar suas preferências.',
  );

  limparEstado(): void {
    this.painel.limpar();
    this.preferencias.limpar();
  }

  async criarConvite(): Promise<ResultadoOperacao> {
    const { error } = await supabase.rpc('dieta_dupla_criar_convite');
    return this.concluir(error);
  }

  async entrar(codigo: string): Promise<ResultadoOperacao> {
    const invalido = validarCodigo(codigo);
    if (invalido) return { ok: false, erro: invalido };
    const { error } = await supabase.rpc('dieta_dupla_entrar', { p_codigo: normalizarCodigo(codigo) });
    return this.concluir(error);
  }

  async encerrar(): Promise<ResultadoOperacao> {
    const { error } = await supabase.rpc('dieta_dupla_encerrar');
    return this.concluir(error);
  }

  async salvarPreferencias(p: PreferenciasDupla): Promise<ResultadoOperacao> {
    const apelido = (p.apelido ?? '').trim();
    const invalido = validarApelido(apelido);
    if (invalido) return { ok: false, erro: invalido };
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: 'Sua sessão expirou. Entre novamente.' };

    const { error } = await supabase.from('dieta_dupla_preferencias').upsert(
      {
        id_usuario: idUsuario,
        apelido: apelido || null,
        compartilhar_progresso: p.compartilharProgresso,
        compartilhar_peso: p.compartilharPeso,
        compartilhar_alimentacao: p.compartilharAlimentacao,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id_usuario' },
    );
    if (error) {
      registrarErro('dieta', 'Erro ao salvar preferências da dupla', error);
      return { ok: false, erro: mensagemErroDupla(error.message) };
    }
    await Promise.all([this.preferencias.carregar(true), this.painel.carregar(true)]);
    return { ok: true };
  }

  private async concluir(error: { message: string } | null): Promise<ResultadoOperacao> {
    if (error) {
      registrarErro('dieta', 'Erro na dupla', error);
      return { ok: false, erro: mensagemErroDupla(error.message) };
    }
    await this.painel.carregar(true);
    return { ok: true };
  }

  private async carregarPainel(): Promise<PainelDupla> {
    const { data, error } = await supabase.rpc('dieta_dupla_painel');
    if (error) throw new ErroDieta(mensagemErroDupla(error.message));
    return lerPainelDupla(data);
  }

  private async carregarPreferencias(idUsuario: string): Promise<PreferenciasDupla> {
    const { data, error } = await supabase
      .from('dieta_dupla_preferencias')
      .select('apelido, compartilhar_progresso, compartilhar_peso, compartilhar_alimentacao')
      .eq('id_usuario', idUsuario)
      .maybeSingle();
    if (error) throw new ErroDieta(mensagemErroDupla(error.message));
    if (!data) return { ...PREFERENCIAS_PADRAO };
    return {
      apelido: data.apelido ?? null,
      compartilharProgresso: data.compartilhar_progresso !== false,
      compartilharPeso: data.compartilhar_peso === true,
      compartilharAlimentacao: data.compartilhar_alimentacao === true,
    };
  }
}
