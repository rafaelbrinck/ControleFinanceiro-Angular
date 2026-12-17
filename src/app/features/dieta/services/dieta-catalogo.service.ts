import { Injectable, inject } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { CatalogoAlimento, CatalogoEntrada, ConquistaNova } from '@app/shared/models/dieta';
import {
  escaparLike,
  normalizarNomeAlimento,
  ordenarResultados,
  validarCatalogoEntrada,
} from '../utils/dieta-catalogo';
import {
  PreenchimentoCatalogo,
  codigoBarrasValido,
  converterOpenFoodFacts,
  normalizarCodigoBarras,
} from '../utils/dieta-codigo-barras';
import { DietaConquistasService } from './dieta-conquistas.service';
import { DietaGamificacaoService } from './dieta-gamificacao.service';
import { obterIdUsuarioAutenticado } from './dieta-recurso';
import { registrarErro } from '@app/core/logs/registro-erros';

const COLUNAS =
  'id, nome, categoria, unidade, kcal_100, proteinas_100, carboidratos_100, gorduras_100, porcao_nome, porcao_quantidade, origem, criado_por';
const LIMITE_BUSCA = 20;
const MSG_SESSAO = 'Sua sessão expirou. Entre novamente para continuar.';
const MSG_SEM_CATALOGO = 'O catálogo ainda não foi ativado no banco (falta rodar o SQL da etapa 09).';
const MSG_SEM_CODIGO = 'O código de barras ainda não foi ativado no banco. Rode o arquivo database/dieta/15-codigo-barras.sql no Supabase.';
const OPEN_FOOD_FACTS = 'https://world.openfoodfacts.org/api/v2/product/';
const CAMPOS_OFF =
  'product_name,product_name_pt,generic_name,generic_name_pt,brands,quantity,serving_size,serving_quantity,nutriments';

export type ResultadoCodigo =
  | { tipo: 'catalogo'; item: CatalogoAlimento }
  | { tipo: 'externo'; preenchimento: PreenchimentoCatalogo }
  | { tipo: 'nao_encontrado' }
  | { tipo: 'erro'; erro: string };

export type ResultadoCatalogo =
  | { ok: true; item: CatalogoAlimento; conquistas?: ConquistaNova[] }
  | { ok: false; erro: string };

/** Catálogo de alimentos compartilhado entre todos os usuários. */
@Injectable({ providedIn: 'root' })
export class DietaCatalogoService {
  private readonly gamificacao = inject(DietaGamificacaoService);
  private readonly conquistas = inject(DietaConquistasService);
  private idUsuario: string | null = null;

  /** Busca por nome (sem acento/maiúsculas). Lança erro em falha de rede/banco. */
  async buscar(termo: string): Promise<CatalogoAlimento[]> {
    const t = normalizarNomeAlimento(termo);
    if (t.length < 2) return [];
    const { data, error } = await supabase
      .from('dieta_catalogo_alimentos')
      .select(COLUNAS)
      .ilike('nome_busca', `%${escaparLike(t)}%`)
      .order('nome_busca', { ascending: true })
      .limit(LIMITE_BUSCA);
    if (error) throw new Error(this.traduzir(error.message, 'Não foi possível buscar no catálogo.'));
    return ordenarResultados(((data ?? []) as CatalogoAlimento[]).map(normalizarLinha), t);
  }

  async obter(id: string): Promise<CatalogoAlimento | null> {
    const { data, error } = await supabase.from('dieta_catalogo_alimentos').select(COLUNAS).eq('id', id).maybeSingle();
    if (error || !data) return null;
    return normalizarLinha(data as CatalogoAlimento);
  }

  /**
   * Procura o código no catálogo de vocês e, se não houver, no Open Food Facts
   * (base pública). Só o número do código é enviado para fora.
   */
  async buscarPorCodigo(texto: string): Promise<ResultadoCodigo> {
    const codigo = normalizarCodigoBarras(texto);
    if (!codigoBarrasValido(codigo)) return { tipo: 'erro', erro: 'Código de barras inválido. Confira os números.' };

    const { data, error } = await supabase
      .from('dieta_catalogo_alimentos')
      .select(COLUNAS)
      .eq('codigo_barras', codigo)
      .limit(1);
    if (error) {
      registrarErro('dieta', 'Catálogo (código de barras)', error);
      if (/codigo_barras|42703|PGRST204/.test(error.message)) return { tipo: 'erro', erro: MSG_SEM_CODIGO };
      return { tipo: 'erro', erro: this.traduzir(error.message, 'Não foi possível buscar no catálogo.') };
    }
    if (data?.length) return { tipo: 'catalogo', item: normalizarLinha(data[0] as CatalogoAlimento) };

    const controle = new AbortController();
    const limite = setTimeout(() => controle.abort(), 10000);
    try {
      const resp = await fetch(`${OPEN_FOOD_FACTS}${codigo}.json?fields=${CAMPOS_OFF}`, { signal: controle.signal });
      if (resp.status === 404) return { tipo: 'nao_encontrado' };
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as { status?: number; product?: unknown };
      if (json.status !== 1 || !json.product) return { tipo: 'nao_encontrado' };
      const p = converterOpenFoodFacts(codigo, json.product);
      return p ? { tipo: 'externo', preenchimento: p } : { tipo: 'nao_encontrado' };
    } catch (e) {
      registrarErro('dieta', 'Open Food Facts', e);
      // Sem resposta da base externa: segue para o cadastro manual com o código.
      return { tipo: 'nao_encontrado' };
    } finally {
      clearTimeout(limite);
    }
  }

  /** Itens com o mesmo nome normalizado (para avisar antes de cadastrar). */
  async existeNome(nome: string, ignorarId?: string): Promise<CatalogoAlimento | null> {
    const t = normalizarNomeAlimento(nome);
    if (!t) return null;
    const { data } = await supabase.from('dieta_catalogo_alimentos').select(COLUNAS).eq('nome_busca', t).limit(1);
    const item = (data?.[0] as CatalogoAlimento | undefined) ?? null;
    return item && item.id !== ignorarId ? normalizarLinha(item) : null;
  }

  /** O item foi cadastrado pelo usuário logado (pode editar/excluir). */
  ehMeu(item: CatalogoAlimento): boolean {
    return item.origem === 'comunidade' && !!this.idUsuario && item.criado_por === this.idUsuario;
  }

  /** Garante o id do usuário em memória para `ehMeu` (vem da sessão do Supabase). */
  async prepararSessao(): Promise<void> {
    this.idUsuario = await obterIdUsuarioAutenticado();
  }

  async criar(e: CatalogoEntrada, codigoBarras: string | null = null): Promise<ResultadoCatalogo> {
    const invalido = validarCatalogoEntrada(e);
    if (invalido) return { ok: false, erro: invalido };
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };
    this.idUsuario = idUsuario;

    // origem e criado_por também são forçados pelo banco (gatilho + RLS).
    const { data, error } = await supabase
      .from('dieta_catalogo_alimentos')
      .insert({
        ...this.colunas(e),
        origem: 'comunidade',
        criado_por: idUsuario,
        // A coluna só existe após o SQL 15: enviada apenas quando há código.
        ...(codigoBarras ? { codigo_barras: normalizarCodigoBarras(codigoBarras) } : {}),
      })
      .select(COLUNAS)
      .single();
    if (error) return { ok: false, erro: this.traduzir(error.message, 'Não foi possível cadastrar o alimento.') };
    // Cadastrar pode desbloquear a conquista "Colaborador" (gatilho no banco).
    this.gamificacao.limparEstado();
    this.conquistas.limparEstado();
    return { ok: true, item: normalizarLinha(data as CatalogoAlimento), conquistas: await this.conquistas.buscarNovas() };
  }

  async atualizar(id: string, e: CatalogoEntrada): Promise<ResultadoCatalogo> {
    const invalido = validarCatalogoEntrada(e);
    if (invalido) return { ok: false, erro: invalido };
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };

    const { data, error } = await supabase
      .from('dieta_catalogo_alimentos')
      .update(this.colunas(e))
      .eq('id', id)
      .eq('criado_por', idUsuario)
      .eq('origem', 'comunidade')
      .select(COLUNAS);
    if (error) return { ok: false, erro: this.traduzir(error.message, 'Não foi possível salvar o alimento.') };
    if (!data?.length) return { ok: false, erro: 'Só quem cadastrou o alimento pode alterá-lo.' };
    return { ok: true, item: normalizarLinha(data[0] as CatalogoAlimento) };
  }

  async excluir(id: string): Promise<{ ok: true } | { ok: false; erro: string }> {
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) return { ok: false, erro: MSG_SESSAO };
    const { data, error } = await supabase
      .from('dieta_catalogo_alimentos')
      .delete()
      .eq('id', id)
      .eq('criado_por', idUsuario)
      .eq('origem', 'comunidade')
      .select('id');
    if (error) return { ok: false, erro: this.traduzir(error.message, 'Não foi possível excluir o alimento.') };
    if (!data?.length) return { ok: false, erro: 'Só quem cadastrou o alimento pode excluí-lo.' };
    return { ok: true };
  }

  private colunas(e: CatalogoEntrada) {
    const porcaoNome = (e.porcaoNome ?? '').trim();
    return {
      nome: e.nome.trim().replace(/\s+/g, ' '),
      categoria: e.categoria,
      unidade: e.unidade,
      kcal_100: e.kcal100,
      proteinas_100: e.proteinas100,
      carboidratos_100: e.carboidratos100,
      gorduras_100: e.gorduras100,
      porcao_nome: porcaoNome || null,
      porcao_quantidade: porcaoNome ? e.porcaoQuantidade : null,
    };
  }

  private traduzir(detalhe: string, padrao: string): string {
    registrarErro('dieta', 'Catálogo de alimentos', detalhe);
    if (/dieta_catalogo_codigo_barras_unico/.test(detalhe)) return 'Esse código de barras já está cadastrado no catálogo.';
    if (/codigo_barras/.test(detalhe)) return MSG_SEM_CODIGO;
    if (/LIMITE_CATALOGO/.test(detalhe)) return 'Você atingiu o limite de 30 alimentos cadastrados por dia. Tente amanhã.';
    if (/duplicate key|dieta_catalogo_nome_unico|23505/.test(detalhe)) {
      return 'Já existe um alimento com esse nome no catálogo. Use o existente ou escolha outro nome.';
    }
    if (/dieta_catalogo_alimentos|42P01|PGRST205/.test(detalhe)) return MSG_SEM_CATALOGO;
    return padrao;
  }
}

/** numeric chega como string em alguns casos: converte para número. */
function normalizarLinha(c: CatalogoAlimento): CatalogoAlimento {
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    ...c,
    kcal_100: Number(c.kcal_100),
    proteinas_100: n(c.proteinas_100),
    carboidratos_100: n(c.carboidratos_100),
    gorduras_100: n(c.gorduras_100),
    porcao_quantidade: n(c.porcao_quantidade),
  };
}
