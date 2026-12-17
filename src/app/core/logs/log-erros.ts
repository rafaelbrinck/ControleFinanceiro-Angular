/**
 * Log de erros: regras puras (sem Supabase), para poder testar.
 *
 * O registro guarda só a mensagem do erro e onde ele aconteceu. Nunca guarda
 * dados de formulário; textos que pareçam e-mail, CPF/CNPJ ou token são
 * mascarados antes de sair do aparelho.
 */

/** Linha da tabela app_logs_erro (user_id é preenchido pelo banco). */
export interface RegistroErro {
  modulo: string;
  acao: string;
  mensagem: string;
  codigo: string | null;
  tela: string | null;
  aparelho: string | null;
  ocorrido_em: string;
}

/** Mesmos limites dos checks da tabela (database/logs/01-criar-log-erros.sql). */
export const LIMITES_LOG = {
  modulo: 40,
  acao: 120,
  mensagem: 1000,
  codigo: 20,
  tela: 200,
  aparelho: 300,
} as const;

export interface ContextoErro {
  tela: string | null;
  aparelho: string | null;
}

export function cortar(texto: string, max: number): string {
  return texto.length > max ? `${texto.slice(0, max - 1)}…` : texto;
}

/** Mascara dados pessoais ou secretos que possam vir dentro de uma mensagem de erro. */
export function limparTexto(texto: string): string {
  return texto
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, '[cnpj]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[cpf]')
    // Ex.: invalid input syntax for type numeric: "abc" → não guarda o valor digitado.
    .replace(/(invalid input (?:syntax|value)[^:]*:\s*)"[^"]*"/gi, '$1"…"')
    .replace(/\s+/g, ' ')
    .trim();
}

function textoOuNulo(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() ? valor.trim() : null;
}

/**
 * Tira mensagem e código de qualquer coisa que chegue como erro: texto, Error,
 * erro do Supabase ({ message, code, details, hint }).
 * `details` não é usado: no Postgres ele pode trazer os valores da linha.
 */
export function extrairErro(detalhe: unknown): { mensagem: string; codigo: string | null } {
  if (detalhe == null) return { mensagem: 'Sem detalhes', codigo: null };
  if (typeof detalhe === 'string') return { mensagem: detalhe.trim() || 'Sem detalhes', codigo: null };

  if (typeof detalhe === 'object') {
    const obj = detalhe as Record<string, unknown>;
    const msg = textoOuNulo(obj['message']);
    const nome = detalhe instanceof Error && detalhe.name !== 'Error' ? detalhe.name : null;
    const hint = textoOuNulo(obj['hint']);
    const codigo = textoOuNulo(obj['code']) ?? (typeof obj['status'] === 'number' ? String(obj['status']) : null);
    const partes = [nome && msg ? `${nome}: ${msg}` : (msg ?? nome), hint ? `(dica: ${hint})` : null];
    const mensagem = partes.filter(Boolean).join(' ');
    return { mensagem: mensagem || 'Erro sem mensagem', codigo };
  }

  return { mensagem: String(detalhe), codigo: null };
}

export function montarRegistro(
  modulo: string,
  acao: string,
  detalhe: unknown,
  contexto: ContextoErro,
  agora: Date,
): RegistroErro {
  const { mensagem, codigo } = extrairErro(detalhe);
  const acaoLimpa = limparTexto(acao).replace(/:$/, '') || 'Sem ação';
  return {
    modulo: cortar(limparTexto(modulo) || 'app', LIMITES_LOG.modulo),
    acao: cortar(acaoLimpa, LIMITES_LOG.acao),
    mensagem: cortar(limparTexto(mensagem) || 'Sem detalhes', LIMITES_LOG.mensagem),
    codigo: codigo ? cortar(codigo, LIMITES_LOG.codigo) : null,
    tela: contexto.tela ? cortar(contexto.tela.split(/[?#]/)[0], LIMITES_LOG.tela) : null,
    aparelho: contexto.aparelho ? cortar(contexto.aparelho, LIMITES_LOG.aparelho) : null,
    ocorrido_em: agora.toISOString(),
  };
}

/** Mesmo erro, no mesmo lugar: usado para não gravar repetido em sequência. */
export function chaveRepeticao(r: Pick<RegistroErro, 'modulo' | 'acao' | 'mensagem'>): string {
  return `${r.modulo}|${r.acao}|${r.mensagem}`;
}

/**
 * Erro do banco que não adianta tentar de novo (tabela não existe, sem
 * permissão, valor fora da regra). Falha de rede não tem código: tenta depois.
 */
export function ehErroPermanente(erro: { code?: unknown } | null | undefined): boolean {
  return typeof erro?.code === 'string' && erro.code.trim() !== '';
}

// ---------------------------------------------------------------------------
// Fila com envio

export const MAX_FILA_LOG = 20;
export const JANELA_REPETICAO_MS = 60 * 1000;
export const CHAVE_FILA_LOG = 'app:logs-erro:fila';

export type ResultadoEnvio = { ok: true } | { ok: false; permanente: boolean };
export type EnviadorLog = (registros: RegistroErro[]) => Promise<ResultadoEnvio>;
export type ArmazenamentoLog = Pick<Storage, 'getItem' | 'setItem'>;

interface ItemFila {
  k: string;
  r: RegistroErro;
}

/**
 * Guarda os erros numa fila (no aparelho, se der) e envia em lote.
 * Sem internet ou sem sessão, a fila espera a próxima tentativa.
 * Nunca lança erro para quem chamou.
 */
export class RegistradorErros {
  private readonly ultimos = new Map<string, number>();
  private memoria: ItemFila[] = [];
  private enviando: Promise<void> | null = null;
  private seq = 0;

  constructor(
    private readonly enviar: EnviadorLog,
    private readonly armazenamento: ArmazenamentoLog | null,
    private readonly contexto: () => ContextoErro,
    private readonly relogio: () => number = () => Date.now(),
  ) {}

  /** Registra o erro e tenta enviar. Retorna false se foi ignorado (repetido). */
  registrar(modulo: string, acao: string, detalhe: unknown): boolean {
    try {
      const agora = this.relogio();
      const registro = montarRegistro(modulo, acao, detalhe, this.contexto(), new Date(agora));
      const chave = chaveRepeticao(registro);
      const ultimo = this.ultimos.get(chave);
      if (ultimo !== undefined && agora - ultimo < JANELA_REPETICAO_MS) return false;
      this.lembrar(chave, agora);

      const fila = this.lerFila();
      fila.push({ k: `${agora}-${++this.seq}`, r: registro });
      this.salvarFila(fila.slice(-MAX_FILA_LOG));
      void this.descarregar();
      return true;
    } catch {
      return false;
    }
  }

  /** Envia o que estiver na fila. Chamadas simultâneas esperam o mesmo envio. */
  descarregar(): Promise<void> {
    if (!this.enviando) {
      this.enviando = this.enviarFila().finally(() => {
        this.enviando = null;
      });
    }
    return this.enviando;
  }

  /** Quantos erros estão esperando envio (para testes). */
  pendentes(): number {
    return this.lerFila().length;
  }

  private async enviarFila(): Promise<void> {
    for (let tentativas = 0; tentativas < 5; tentativas++) {
      const lote = this.lerFila();
      if (!lote.length) return;
      let resultado: ResultadoEnvio;
      try {
        resultado = await this.enviar(lote.map((i) => i.r));
      } catch {
        resultado = { ok: false, permanente: false };
      }
      if (!resultado.ok && !resultado.permanente) return;
      // Enviado (ou sem chance de entrar): tira só esses da fila.
      const enviados = new Set(lote.map((i) => i.k));
      this.salvarFila(this.lerFila().filter((i) => !enviados.has(i.k)));
    }
  }

  private lembrar(chave: string, agora: number): void {
    this.ultimos.set(chave, agora);
    if (this.ultimos.size <= 100) return;
    for (const [k, t] of this.ultimos) {
      if (agora - t >= JANELA_REPETICAO_MS) this.ultimos.delete(k);
    }
  }

  private lerFila(): ItemFila[] {
    if (!this.armazenamento) return [...this.memoria];
    try {
      const bruto = this.armazenamento.getItem(CHAVE_FILA_LOG);
      const lista = bruto ? (JSON.parse(bruto) as unknown) : [];
      return Array.isArray(lista) ? (lista as ItemFila[]).filter((i) => i && typeof i.k === 'string' && i.r) : [];
    } catch {
      return [...this.memoria];
    }
  }

  private salvarFila(fila: ItemFila[]): void {
    this.memoria = fila;
    if (!this.armazenamento) return;
    try {
      this.armazenamento.setItem(CHAVE_FILA_LOG, JSON.stringify(fila));
    } catch {
      // Sem espaço ou modo privado: fica só na memória.
    }
  }
}
