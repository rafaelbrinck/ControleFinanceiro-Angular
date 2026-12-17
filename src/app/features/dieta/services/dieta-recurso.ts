import { signal } from '@angular/core';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { SecaoDados } from '@app/shared/models/dieta';
import { registrarErro } from '@app/core/logs/registro-erros';

/** Tamanho de página do PostgREST (limite padrão de linhas por requisição no Supabase). */
export const TAMANHO_PAGINA = 1000;

/**
 * Id do usuário autenticado, lido da sessão do Supabase Auth (JWT local).
 * Não depende do estado do LoginService, que pode ainda estar sendo restaurado.
 * O isolamento real dos dados depende das políticas RLS no banco.
 */
export async function obterIdUsuarioAutenticado(): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    registrarErro('dieta', 'Erro ao ler sessão', error);
    return null;
  }
  return data.session?.user.id ?? null;
}

/**
 * Busca todas as linhas de uma consulta paginando de TAMANHO_PAGINA em TAMANHO_PAGINA.
 * `montar(de, ate)` deve devolver a consulta com `.range(de, ate)` aplicado.
 */
export async function buscarTodasPaginas<T>(
  montar: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += TAMANHO_PAGINA) {
    const { data, error } = await montar(de, de + TAMANHO_PAGINA - 1);
    if (error) throw new Error(error.message);
    const pagina = data ?? [];
    linhas.push(...pagina);
    if (pagina.length < TAMANHO_PAGINA) return linhas;
  }
}

/** Erro com mensagem já pronta para o usuário (ex.: "falta rodar o SQL"). */
export class ErroDieta extends Error {}

const VAZIO: SecaoDados<never> = { estado: 'ocioso', dados: null, erro: null };

/**
 * Recurso carregável com cache por usuário, deduplicação de requisições em
 * andamento e estado exposto como signal (carregando / pronto / erro).
 */
export class RecursoDieta<T> {
  private readonly _estado = signal<SecaoDados<T>>(VAZIO);
  readonly estado = this._estado.asReadonly();

  private usuarioCache: string | null = null;
  private emAndamento: Promise<void> | null = null;
  private seq = 0;

  constructor(
    private readonly carregador: (idUsuario: string) => Promise<T>,
    private readonly mensagemErro: string,
  ) {}

  async carregar(forcar = false): Promise<void> {
    const idUsuario = await obterIdUsuarioAutenticado();
    if (!idUsuario) {
      this.usuarioCache = null;
      this._estado.set({
        estado: 'erro',
        dados: null,
        erro: 'Sua sessão expirou. Entre novamente para ver seus dados.',
      });
      return;
    }

    const mesmoUsuario = this.usuarioCache === idUsuario;
    if (!forcar && mesmoUsuario && this._estado().estado === 'pronto') return;
    if (!forcar && mesmoUsuario && this.emAndamento) return this.emAndamento;

    const minhaSeq = ++this.seq;
    this.usuarioCache = idUsuario;
    // Recarga do mesmo usuário com dados já exibidos: atualiza sem voltar ao esqueleto.
    const silenciosa = mesmoUsuario && this._estado().estado === 'pronto';
    if (!silenciosa) {
      this._estado.set({ estado: 'carregando', dados: null, erro: null });
    }

    const tarefa = (async () => {
      try {
        const dados = await this.carregador(idUsuario);
        if (minhaSeq === this.seq) {
          this._estado.set({ estado: 'pronto', dados, erro: null });
        }
      } catch (e) {
        registrarErro('dieta', this.mensagemErro, e);
        if (minhaSeq === this.seq) {
          const erro = e instanceof ErroDieta ? e.message : this.mensagemErro;
          this._estado.set({ estado: 'erro', dados: null, erro });
        }
      }
    })();

    this.emAndamento = tarefa;
    try {
      await tarefa;
    } finally {
      if (this.emAndamento === tarefa) this.emAndamento = null;
    }
  }

  limpar(): void {
    this.seq++;
    this.usuarioCache = null;
    this.emAndamento = null;
    this._estado.set(VAZIO);
  }
}

/**
 * Garante o histórico carregado (reaproveitando o cache, sem nova requisição
 * quando já está pronto) e devolve os dados, ou lança o erro da carga.
 * Usado pelos resumos do dashboard para compartilhar a mesma fonte da página.
 */
export async function historicoPronto<T>(recurso: RecursoDieta<T>): Promise<T> {
  await recurso.carregar();
  const s = recurso.estado();
  if (s.estado !== 'pronto' || s.dados === null) {
    throw new Error(s.erro ?? 'Histórico indisponível.');
  }
  return s.dados;
}
