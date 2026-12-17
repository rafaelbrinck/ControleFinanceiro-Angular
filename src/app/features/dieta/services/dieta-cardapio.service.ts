import { Injectable, inject, signal } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { ResultadoOperacao } from '@app/shared/models/dieta';
import { CardapioEntrada, CardapioItem, diasDaSemana } from '../utils/dieta-cardapio';
import { deslocarDia } from '../utils/dieta-alimentacao';
import { obterIdUsuarioAutenticado } from './dieta-recurso';
import { registrarErro } from '@app/core/logs/registro-erros';

export type EstadoCardapio =
  | { estado: 'carregando' }
  | { estado: 'erro'; erro: string }
  | { estado: 'pronto'; segunda: string; itens: CardapioItem[]; semanaPassada: CardapioItem[] };

const TABELA = 'dieta_cardapio';
const COLUNAS = 'id, dia, tipo_refeicao, id_catalogo, nome, unidade, gramas, quantidade, calorias, proteinas, carboidratos, gorduras, created_at';
const MSG_SQL = 'O cardápio ainda não foi ativado no banco (falta rodar o SQL 18).';
const MSG_SESSAO = 'Sua sessão expirou. Entre novamente para continuar.';
const FALTA_SQL = /dieta_cardapio|42P01|PGRST205/;
const LIMITE_INSERCAO = 300;

const numero = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

/** Cardápio da semana (só seu; RLS no banco). */
@Injectable({ providedIn: 'root' })
export class DietaCardapioService {
  private readonly _estado = signal<EstadoCardapio>({ estado: 'carregando' });
  readonly estado = this._estado.asReadonly();
  private seq = 0;

  /** Carrega a semana e a anterior (para oferecer "Copiar semana passada"). */
  async carregarSemana(segunda: string): Promise<void> {
    const minha = ++this.seq;
    const atual = this._estado();
    if (atual.estado !== 'pronto' || atual.segunda !== segunda) this._estado.set({ estado: 'carregando' });

    const idUsuario = await obterIdUsuarioAutenticado();
    if (minha !== this.seq) return;
    if (!idUsuario) {
      this._estado.set({ estado: 'erro', erro: MSG_SESSAO });
      return;
    }
    const inicio = deslocarDia(segunda, -7);
    const fim = diasDaSemana(segunda).at(-1)!.dia;
    const { data, error } = await supabase
      .from(TABELA)
      .select(COLUNAS)
      .eq('id_usuario', idUsuario)
      .gte('dia', inicio)
      .lte('dia', fim)
      .order('created_at', { ascending: true })
      .limit(2000);
    if (minha !== this.seq) return;
    if (error) {
      registrarErro('dieta', 'Erro ao carregar cardápio', error);
      this._estado.set({ estado: 'erro', erro: FALTA_SQL.test(error.message) ? MSG_SQL : 'Não foi possível carregar o cardápio.' });
      return;
    }
    const todos = (data ?? []).map((r) => this.normalizar(r as Record<string, unknown>));
    this._estado.set({
      estado: 'pronto',
      segunda,
      itens: todos.filter((i) => i.dia >= segunda),
      semanaPassada: todos.filter((i) => i.dia < segunda),
    });
  }

  async adicionar(entradas: CardapioEntrada[]): Promise<ResultadoOperacao> {
    if (!entradas.length) return { ok: true };
    if (entradas.length > LIMITE_INSERCAO) return { ok: false, erro: 'Itens demais de uma vez.' };
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };
    const { error } = await supabase.from(TABELA).insert(entradas.map((e) => ({ ...e, id_usuario: idUsuario })));
    return this.depois(error, 'Não foi possível salvar no cardápio.');
  }

  async remover(id: string): Promise<ResultadoOperacao> {
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };
    const { error } = await supabase.from(TABELA).delete().eq('id', id).eq('id_usuario', idUsuario);
    return this.depois(error, 'Não foi possível remover o item.');
  }

  /** Apaga tudo de um dia (usado ao substituir um dia por outro). */
  async limparDia(dia: string): Promise<ResultadoOperacao> {
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };
    const { error } = await supabase.from(TABELA).delete().eq('id_usuario', idUsuario).eq('dia', dia);
    return this.depois(error, 'Não foi possível limpar o dia.');
  }

  private async depois(error: { message: string } | null, mensagem: string): Promise<ResultadoOperacao> {
    const s = this._estado();
    if (s.estado === 'pronto') await this.carregarSemana(s.segunda);
    if (error) {
      registrarErro('dieta', mensagem, error);
      return { ok: false, erro: FALTA_SQL.test(error.message) ? MSG_SQL : mensagem };
    }
    return { ok: true };
  }

  private normalizar(r: Record<string, unknown>): CardapioItem {
    return {
      ...(r as unknown as CardapioItem),
      gramas: Number(r['gramas']),
      calorias: Number(r['calorias']),
      proteinas: numero(r['proteinas']),
      carboidratos: numero(r['carboidratos']),
      gorduras: numero(r['gorduras']),
    };
  }
}
