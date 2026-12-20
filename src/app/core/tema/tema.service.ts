import { Injectable, computed, inject, signal } from '@angular/core';
import { AREAS_TEMA, AreaTema, COR_PADRAO, gerarTons, lerEscolhas, normalizarHex, variaveisDaArea } from './paleta-area';
import { PreferenciasRepositorio } from './preferencias.repositorio';

/** Chave do aparelho onde fica a cópia das cores (abre o app já com a cor certa). */
export const CHAVE_CORES = 'myhub.cores-areas';

/** Espera depois da última mudança antes de gravar na conta (o seletor de cor muda muito rápido). */
export const ESPERA_SALVAR_CONTA_MS = 800;

type Escolhas = Partial<Record<AreaTema, string>>;

/**
 * Cores das áreas escolhidas pela pessoa.
 * Grava as variáveis --tema-<area>-* no <html>, por cima dos padrões de temas.css.
 * Área sem escolha (ou com a cor padrão) usa o padrão afinado à mão.
 *
 * Onde fica salvo:
 *  - na conta (tabela preferencias_usuario), para valer em qualquer aparelho;
 *  - uma cópia no aparelho, para o app já abrir com a cor certa (e se a conta falhar).
 * Ao sair da conta, o aparelho volta às cores padrão.
 */
@Injectable({ providedIn: 'root' })
export class TemaService {
  private readonly repo = inject(PreferenciasRepositorio);
  private readonly escolhas = signal<Escolhas>({});
  private readonly naConta = signal(false);

  /** Conta as mudanças feitas na tela, para uma leitura antiga da conta não desfazer uma escolha nova. */
  private versao = 0;
  private timerSalvar: ReturnType<typeof setTimeout> | null = null;
  private iniciado = false;

  /** Só as áreas trocadas pela pessoa. */
  readonly personalizadas = this.escolhas.asReadonly();
  readonly temPersonalizacao = computed(() => Object.keys(this.escolhas()).length > 0);
  /** true quando a conta respondeu: as cores acompanham a pessoa em outros aparelhos. */
  readonly salvoNaConta = this.naConta.asReadonly();

  /** Lê a cópia do aparelho, aplica e passa a acompanhar a conta. Chamado na abertura do app. */
  iniciar(): void {
    let bruto: unknown = null;
    try {
      const texto = this.armazenamento()?.getItem(CHAVE_CORES);
      bruto = texto ? JSON.parse(texto) : null;
    } catch {
      bruto = null;
    }
    this.substituir(lerEscolhas(bruto), false);

    if (this.iniciado) return;
    this.iniciado = true;
    this.repo.aoMudarSessao((evento) => {
      if (evento === 'entrou') void this.sincronizarComConta();
      else this.aoSairDaConta();
    });
  }

  /** Busca as cores da conta. Se a conta ainda não tem, leva para lá as do aparelho. */
  async sincronizarComConta(): Promise<void> {
    if (this.timerSalvar) return; // há uma mudança esperando para ser gravada: ela vence
    const versaoNoInicio = this.versao;
    const leitura = await this.repo.carregarCores();
    if (this.versao !== versaoNoInicio) return; // a pessoa mexeu enquanto carregava

    if (leitura.tipo === 'ok') {
      this.naConta.set(true);
      this.substituir(lerEscolhas(leitura.cores), true);
    } else if (leitura.tipo === 'vazio') {
      this.naConta.set(true);
      if (this.temPersonalizacao()) await this.repo.salvarCores({ ...this.escolhas() });
    } else {
      this.naConta.set(false);
    }
  }

  /** A cor escolhida (como a pessoa escolheu) ou a padrão. */
  corEscolhida(area: AreaTema): string {
    return this.escolhas()[area] ?? COR_PADRAO[area];
  }

  definir(area: AreaTema, cor: string): void {
    const hex = normalizarHex(cor);
    if (!hex) return;
    const nova: Escolhas = { ...this.escolhas() };
    if (hex === COR_PADRAO[area]) delete nova[area];
    else nova[area] = hex;
    this.mudou(nova);
  }

  voltarAoPadrao(area: AreaTema): void {
    this.definir(area, COR_PADRAO[area]);
  }

  voltarTodas(): void {
    this.mudou({});
  }

  private mudou(nova: Escolhas): void {
    this.versao++;
    this.substituir(nova, true);
    this.agendarSalvarNaConta();
  }

  private agendarSalvarNaConta(): void {
    if (this.timerSalvar) clearTimeout(this.timerSalvar);
    this.timerSalvar = setTimeout(() => {
      this.timerSalvar = null;
      void this.repo.salvarCores({ ...this.escolhas() }).then((ok) => {
        if (ok) this.naConta.set(true);
      });
    }, ESPERA_SALVAR_CONTA_MS);
  }

  private aoSairDaConta(): void {
    if (this.timerSalvar) clearTimeout(this.timerSalvar);
    this.timerSalvar = null;
    this.versao++;
    this.naConta.set(false);
    this.substituir({}, true);
  }

  /** Troca todas as escolhas, aplica no <html> e (se pedido) atualiza a cópia do aparelho. */
  private substituir(nova: Escolhas, guardarNoAparelho: boolean): void {
    this.escolhas.set(nova);
    for (const area of AREAS_TEMA) this.aplicar(area);
    if (guardarNoAparelho) this.guardarNoAparelho();
  }

  private aplicar(area: AreaTema): void {
    const raiz = typeof document === 'undefined' ? null : document.documentElement;
    if (!raiz) return;
    const cor = this.escolhas()[area];
    for (const [nome, valor] of variaveisDaArea(area, gerarTons(cor ?? COR_PADRAO[area]))) {
      if (cor) raiz.style.setProperty(nome, valor);
      else raiz.style.removeProperty(nome);
    }
  }

  private guardarNoAparelho(): void {
    try {
      const loja = this.armazenamento();
      if (!loja) return;
      if (this.temPersonalizacao()) loja.setItem(CHAVE_CORES, JSON.stringify(this.escolhas()));
      else loja.removeItem(CHAVE_CORES);
    } catch {
      /* aparelho sem espaço ou modo privado: a cor vale até fechar o app */
    }
  }

  private armazenamento(): Storage | null {
    return typeof localStorage === 'undefined' ? null : localStorage;
  }
}
