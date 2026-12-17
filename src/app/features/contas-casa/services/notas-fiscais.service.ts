import { Injectable, inject } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { FamilyService } from './family.service';
import { ItemNota, NotaLida } from '../utils/nota-fiscal';
import { registrarErro } from '@app/core/logs/registro-erros';

export type ResultadoLeitura = { ok: true; nota: NotaLida } | { ok: false; erro: string };
export type ResultadoNota = { ok: true } | { ok: false; erro: string };

/** Nota já registrada (histórico da família). */
export interface CompraRegistrada {
  id: string;
  mercado: string;
  emitida_em: string;
  total: number;
  desconto: number;
  valor_pago: number | null;
  qtd_itens: number;
  criado_por: string;
}

export interface ItemCompra {
  ordem: number;
  nome: string;
  quantidade: number;
  unidade: string | null;
  valor_total: number;
}

const FUNCAO = 'nfce-ler';
const MSG_FUNCAO = 'A leitura de notas ainda não foi ativada no Supabase (falta publicar a função nfce-ler).';
const MSG_SQL = 'O histórico de notas ainda não foi ativado no banco (falta rodar o SQL 19).';
const MSG_SESSAO = 'Sua sessão expirou. Entre novamente para continuar.';
const FALTA_SQL = /casa_compras|casa_registrar_compra|42P01|42883|PGRST205|PGRST202/;

/**
 * Notas fiscais (NFC-e) da família. A leitura passa pela função nfce-ler
 * (só lê, não grava); o registro é feito aqui com a sessão do usuário e
 * as regras do banco (casa_sou_membro) decidem o que pode.
 */
@Injectable({ providedIn: 'root' })
export class NotasFiscaisService {
  private readonly familia = inject(FamilyService);

  async ler(p: string): Promise<ResultadoLeitura> {
    const { data, error } = await supabase.functions.invoke<{ nota?: NotaLida; erro?: string }>(FUNCAO, { body: { p } });
    if (data?.nota) return { ok: true, nota: data.nota };
    if (data?.erro) return { ok: false, erro: data.erro };
    return { ok: false, erro: await this.mensagemFuncao(error) };
  }

  async registrar(nota: NotaLida, marcar: string[]): Promise<ResultadoNota> {
    const ctx = await this.contexto();
    if (!ctx.ok) return ctx;
    const itens = nota.itens.map((i: ItemNota) => ({
      codigo: i.codigo,
      nome: i.nome,
      quantidade: i.quantidade,
      unidade: i.unidade,
      valor_unitario: i.valorUnitario,
      valor_total: i.valorTotal,
    }));
    const { error } = await supabase.rpc('casa_registrar_compra', {
      p_familia: ctx.idFamilia,
      p_compra: {
        chave: nota.chave,
        mercado: nota.mercado,
        emitida_em: nota.emitidaEm,
        total: nota.total,
        desconto: nota.desconto,
        valor_pago: nota.valorPago,
      },
      p_itens: itens,
      p_marcar: marcar,
    });
    if (!error) return { ok: true };
    registrarErro('casa', 'Erro ao registrar nota', error);
    if (error.code === '23505' || /casa_compras_nota_unica/.test(error.message)) {
      return { ok: false, erro: 'Essa nota já foi registrada na família.' };
    }
    return { ok: false, erro: FALTA_SQL.test(error.message) ? MSG_SQL : 'Não foi possível salvar a nota. Tente novamente.' };
  }

  async listar(): Promise<{ ok: true; notas: CompraRegistrada[] } | { ok: false; erro: string; semFamilia?: boolean }> {
    const ctx = await this.contexto();
    if (!ctx.ok) return { ...ctx, semFamilia: ctx.erro !== MSG_SESSAO };
    const { data, error } = await supabase
      .from('casa_compras')
      .select('id, mercado, emitida_em, total, desconto, valor_pago, qtd_itens, criado_por')
      .eq('id_familia', ctx.idFamilia)
      .order('emitida_em', { ascending: false })
      .limit(100);
    if (error) {
      registrarErro('casa', 'Erro ao listar notas', error);
      return { ok: false, erro: FALTA_SQL.test(error.message) ? MSG_SQL : 'Não foi possível carregar as notas.' };
    }
    return { ok: true, notas: (data ?? []).map((n) => ({ ...n, total: Number(n.total), desconto: Number(n.desconto) })) as CompraRegistrada[] };
  }

  async itens(idCompra: string): Promise<{ ok: true; itens: ItemCompra[] } | { ok: false; erro: string }> {
    const ctx = await this.contexto();
    if (!ctx.ok) return ctx;
    const { data, error } = await supabase
      .from('casa_compras_itens')
      .select('ordem, nome, quantidade, unidade, valor_total')
      .eq('id_compra', idCompra)
      .eq('id_familia', ctx.idFamilia)
      .order('ordem', { ascending: true });
    if (error) {
      registrarErro('casa', 'Erro ao carregar itens da nota', error);
      return { ok: false, erro: 'Não foi possível carregar os produtos.' };
    }
    return {
      ok: true,
      itens: (data ?? []).map((i) => ({ ...i, quantidade: Number(i.quantidade), valor_total: Number(i.valor_total) })) as ItemCompra[],
    };
  }

  async remover(idCompra: string): Promise<ResultadoNota> {
    const ctx = await this.contexto();
    if (!ctx.ok) return ctx;
    const { error } = await supabase.from('casa_compras').delete().eq('id', idCompra).eq('id_familia', ctx.idFamilia);
    if (error) {
      registrarErro('casa', 'Erro ao remover nota', error);
      return { ok: false, erro: 'Não foi possível remover a nota.' };
    }
    return { ok: true };
  }

  private async mensagemFuncao(error: unknown): Promise<string> {
    const contexto = (error as { context?: Response } | null)?.context;
    if (contexto && typeof contexto.json === 'function') {
      try {
        const corpo = (await contexto.clone().json()) as { erro?: string };
        if (corpo?.erro) return corpo.erro;
      } catch {
        // corpo não é JSON
      }
      if (contexto.status === 404) return MSG_FUNCAO;
      if (contexto.status === 401) return MSG_SESSAO;
    }
    if (error) registrarErro('casa', 'Erro na função nfce-ler', (error as Error).message);
    return 'Não foi possível ler a nota agora. Confira a internet e tente de novo.';
  }

  private async contexto(): Promise<{ ok: true; idFamilia: number } | { ok: false; erro: string }> {
    const { data } = await supabase.auth.getSession();
    if (!data.session?.user.id) return { ok: false, erro: MSG_SESSAO };
    const familia = await this.familia.carregarFamiliaDoUsuario();
    if (!familia?.id) return { ok: false, erro: 'Você ainda não faz parte de uma família na Casa.' };
    return { ok: true, idFamilia: Number(familia.id) };
  }
}
