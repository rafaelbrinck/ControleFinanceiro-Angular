import { Injectable, inject, signal } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { FamilyService } from './family.service';
import { ItemLista, validarItem } from '../utils/lista-compras';
import { registrarErro } from '@app/core/logs/registro-erros';

export type EstadoLista =
  | { estado: 'carregando' }
  | { estado: 'sem_familia' }
  | { estado: 'erro'; erro: string }
  | { estado: 'pronto'; idFamilia: number; itens: ItemLista[] };

export type Resultado = { ok: true } | { ok: false; erro: string };

const TABELA = 'casa_lista_compras';
const COLUNAS = 'id, id_familia, nome, quantidade, origem, semana, comprado, comprado_por, comprado_em, criado_por, created_at';
const MSG_SQL = 'A lista de compras ainda não foi ativada no banco (falta rodar o SQL 18).';
const MSG_SESSAO = 'Sua sessão expirou. Entre novamente para continuar.';
const FALTA_SQL = /casa_lista_compras|casa_sou_membro|42P01|42883|PGRST205|PGRST202/;

/**
 * Lista de compras da família. Quem é membro vê e altera; a garantia é o RLS
 * no banco (casa_sou_membro). O id da família vem do vínculo do usuário.
 */
@Injectable({ providedIn: 'root' })
export class ListaComprasService {
  private readonly familia = inject(FamilyService);

  private readonly _estado = signal<EstadoLista>({ estado: 'carregando' });
  readonly estado = this._estado.asReadonly();
  private seq = 0;
  /** Dono da lista exibida: trocou de conta no aparelho → nada do anterior aparece. */
  private usuarioExibido: string | null = null;

  /** Carrega (ou recarrega em silêncio, se já havia lista na tela). */
  async carregar(): Promise<void> {
    const minha = ++this.seq;
    const { data: sessao } = await supabase.auth.getSession();
    const usuario = sessao.session?.user.id ?? null;
    if (minha !== this.seq) return;
    if (usuario !== this.usuarioExibido || this._estado().estado !== 'pronto') {
      this.usuarioExibido = usuario;
      this._estado.set({ estado: 'carregando' });
    }
    try {
      const familia = await this.familia.carregarFamiliaDoUsuario();
      if (minha !== this.seq) return;
      if (!familia?.id) {
        this._estado.set({ estado: 'sem_familia' });
        return;
      }
      const { data, error } = await supabase
        .from(TABELA)
        .select(COLUNAS)
        .eq('id_familia', familia.id)
        .order('created_at', { ascending: true })
        .limit(500);
      if (minha !== this.seq) return;
      if (error) throw new Error(error.message);
      this._estado.set({ estado: 'pronto', idFamilia: Number(familia.id), itens: (data ?? []) as ItemLista[] });
    } catch (e) {
      if (minha !== this.seq) return;
      const msg = e instanceof Error ? e.message : String(e);
      registrarErro('casa', 'Erro ao carregar a lista de compras', msg);
      this._estado.set({ estado: 'erro', erro: FALTA_SQL.test(msg) ? MSG_SQL : 'Não foi possível carregar a lista de compras.' });
    }
  }

  limparEstado(): void {
    this.seq++;
    this.usuarioExibido = null;
    this._estado.set({ estado: 'carregando' });
  }

  async adicionar(nome: string, quantidade: string): Promise<Resultado> {
    const invalido = validarItem(nome, quantidade);
    if (invalido) return { ok: false, erro: invalido };
    const ctx = await this.contexto();
    if (!ctx.ok) return ctx;
    const { error } = await supabase.from(TABELA).insert({
      id_familia: ctx.idFamilia,
      nome: nome.trim().charAt(0).toLocaleUpperCase('pt-BR') + nome.trim().slice(1),
      quantidade: quantidade.trim() || null,
      origem: 'avulso',
      criado_por: ctx.idUsuario,
    });
    return this.depois(error, 'Não foi possível incluir o item.');
  }

  /** Marca/desmarca. Quem marcou e quando, o banco preenche. */
  async alternar(item: ItemLista): Promise<Resultado> {
    // Otimista: a tela responde na hora; se falhar, a recarga desfaz.
    this.atualizarLocal(item.id, { comprado: !item.comprado, comprado_em: !item.comprado ? new Date().toISOString() : null });
    const { error } = await supabase.from(TABELA).update({ comprado: !item.comprado }).eq('id', item.id);
    return this.depois(error, 'Não foi possível marcar o item.');
  }

  async remover(item: ItemLista): Promise<Resultado> {
    const { error } = await supabase.from(TABELA).delete().eq('id', item.id);
    return this.depois(error, 'Não foi possível remover o item.');
  }

  /** Tira da lista tudo que já foi comprado (da família inteira). */
  async limparComprados(): Promise<Resultado> {
    const s = this._estado();
    if (s.estado !== 'pronto') return { ok: false, erro: 'A lista ainda não carregou.' };
    const { error } = await supabase.from(TABELA).delete().eq('id_familia', s.idFamilia).eq('comprado', true);
    return this.depois(error, 'Não foi possível limpar os comprados.');
  }

  /**
   * Itens vindos do cardápio de uma semana. Gerar de novo a mesma semana
   * substitui só os que VOCÊ gerou e ainda não foram comprados.
   */
  async substituirDoCardapio(semana: string, itens: { nome: string; quantidade: string }[]): Promise<Resultado & { idFamilia?: number }> {
    const ctx = await this.contexto();
    if (!ctx.ok) return ctx;
    const apagar = await supabase
      .from(TABELA)
      .delete()
      .eq('id_familia', ctx.idFamilia)
      .eq('origem', 'cardapio')
      .eq('semana', semana)
      .eq('comprado', false)
      .eq('criado_por', ctx.idUsuario);
    if (apagar.error) return this.depois(apagar.error, 'Não foi possível atualizar a lista.');
    if (itens.length) {
      const { error } = await supabase.from(TABELA).insert(
        itens.map((i) => ({
          id_familia: ctx.idFamilia,
          nome: i.nome.slice(0, 80),
          quantidade: i.quantidade.slice(0, 40) || null,
          origem: 'cardapio',
          semana,
          criado_por: ctx.idUsuario,
        })),
      );
      if (error) return this.depois(error, 'Não foi possível montar a lista.');
    }
    await this.carregar();
    return { ok: true, idFamilia: ctx.idFamilia };
  }

  private async contexto(): Promise<{ ok: true; idFamilia: number; idUsuario: string } | { ok: false; erro: string }> {
    // Dono do registro: sempre o usuário da sessão do Supabase.
    const { data } = await supabase.auth.getSession();
    const idUsuario = data.session?.user.id;
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };
    const familia = await this.familia.carregarFamiliaDoUsuario();
    if (!familia?.id) return { ok: false, erro: 'Você ainda não faz parte de uma família na Casa.' };
    return { ok: true, idFamilia: Number(familia.id), idUsuario };
  }

  private async depois(error: { message: string } | null, mensagem: string): Promise<Resultado> {
    if (error) {
      registrarErro('casa', mensagem, error);
      await this.carregar();
      return { ok: false, erro: FALTA_SQL.test(error.message) ? MSG_SQL : mensagem };
    }
    await this.carregar();
    return { ok: true };
  }

  private atualizarLocal(id: string, mudanca: Partial<ItemLista>): void {
    const s = this._estado();
    if (s.estado !== 'pronto') return;
    this._estado.set({ ...s, itens: s.itens.map((i) => (i.id === id ? { ...i, ...mudanca } : i)) });
  }
}
