import { Component, OnInit, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertaService } from '@app/core/services/alerta.service';
import { AlimentoEntrada, AlimentoRegistro, CatalogoAlimento, TipoRefeicao } from '@app/shared/models/dieta';
import { DietaAlimentacaoService } from '../../../services/dieta-alimentacao.service';
import { DietaCatalogoService } from '../../../services/dieta-catalogo.service';
import {
  NOME_MAX,
  QUANTIDADE_MAX,
  REFEICOES,
  SugestaoAlimento,
  dataNaRefeicao,
  defRefeicao,
  lerCalorias,
  lerMacro,
  refeicaoPorHorario,
  sugerirAlimentos,
  validarAlimentoEntrada,
} from '../../../utils/dieta-alimentacao';
import {
  QUANTIDADE_MAX_G,
  calcularPorQuantidade,
  descreverQuantidade,
  formatarNumero,
  lerDecimal,
  seloOrigem,
} from '../../../utils/dieta-catalogo';
import { chaveDiaLocal } from '../../../utils/dieta-datas';
import { avisarSucesso } from '../../../utils/dieta-feedback';
import { deDatetimeLocal, paraDatetimeLocal } from '../../../utils/dieta-validacoes';
import { DietaCatalogoItemFormComponent } from '../catalogo-item-form/dieta-catalogo-item-form.component';
import { DietaLeitorCodigoComponent } from '../leitor-codigo/dieta-leitor-codigo.component';
import { PreenchimentoCatalogo, preenchimentoVazio } from '../../../utils/dieta-codigo-barras';

/** busca → (catálogo | manual | cadastro no catálogo). */
type Etapa = 'busca' | 'catalogo' | 'manual' | 'cadastro' | 'leitor';

const fmtNum = (n: number | null) => (n === null || n === undefined ? '' : String(n).replace('.', ','));
const ATRASO_BUSCA_MS = 300;
const MULTIPLOS_PORCAO = [0.5, 1, 2, 3];

/** Registro de um alimento: pelo catálogo (calorias calculadas) ou digitando as calorias. */
@Component({
  selector: 'app-dieta-alimento-form',
  standalone: true,
  imports: [FormsModule, DietaCatalogoItemFormComponent, DietaLeitorCodigoComponent],
  templateUrl: './dieta-alimento-form.component.html',
  styleUrl: './dieta-alimento-form.component.scss',
})
export class DietaAlimentoFormComponent implements OnInit {
  private readonly alimentacao = inject(DietaAlimentacaoService);
  protected readonly catalogo = inject(DietaCatalogoService);
  private readonly alertaService = inject(AlertaService);

  /** Registro em edição; nulo para novo alimento. */
  readonly registro = input<AlimentoRegistro | null>(null);
  /** Dia em que o alimento será lançado (yyyy-MM-dd local). */
  readonly dia = input<string>(chaveDiaLocal(new Date()));
  /** Refeição pré-selecionada (botão "+" de uma refeição). */
  readonly tipoInicial = input<TipoRefeicao | null>(null);
  readonly salvo = output<void>();
  readonly cancelado = output<void>();

  protected readonly refeicoes = REFEICOES;
  protected readonly NOME_MAX = NOME_MAX;
  protected readonly QUANTIDADE_MAX = QUANTIDADE_MAX;
  protected readonly multiplos = MULTIPLOS_PORCAO;
  protected readonly maxData = paraDatetimeLocal(new Date());
  protected readonly fmt = formatarNumero;

  protected readonly etapa = signal<Etapa>('busca');
  protected readonly tipo = signal<TipoRefeicao>('almoco');
  protected readonly dataHora = signal(paraDatetimeLocal(new Date()));

  // Busca
  protected readonly termo = signal('');
  protected readonly resultados = signal<CatalogoAlimento[]>([]);
  protected readonly buscando = signal(false);
  protected readonly erroBusca = signal<string | null>(null);
  private seqBusca = 0;

  // Catálogo
  protected readonly item = signal<CatalogoAlimento | null>(null);
  protected readonly qtdTexto = signal('');
  protected readonly porcoes = signal<number | null>(null);
  protected readonly itemEmEdicao = signal<CatalogoAlimento | null>(null);
  protected readonly preenchimento = signal<PreenchimentoCatalogo | null>(null);
  protected readonly selo = seloOrigem;
  protected readonly buscandoCodigo = signal(false);
  protected readonly erroCodigo = signal<string | null>(null);

  // Manual
  protected readonly nome = signal('');
  protected readonly quantidade = signal('');
  protected readonly calorias = signal('');
  protected readonly proteinas = signal('');
  protected readonly carboidratos = signal('');
  protected readonly gorduras = signal('');
  protected readonly mostrarMacros = signal(false);

  protected readonly salvando = signal(false);
  protected readonly carregandoItem = signal(false);
  protected readonly tentou = signal(false);
  protected readonly erro = signal<string | null>(null);

  protected readonly edicao = computed(() => !!this.registro());

  /** Alimentos que a própria pessoa já registrou (repetição rápida). */
  protected readonly recentes = computed<SugestaoAlimento[]>(() => {
    const historico = this.alimentacao.historico.estado().dados ?? [];
    return sugerirAlimentos(historico, this.termo().trim(), this.termo().trim() ? 3 : 5);
  });

  protected readonly quantidadeNum = computed(() => lerDecimal(this.qtdTexto()));

  protected readonly calculado = computed(() => {
    const i = this.item();
    const q = this.quantidadeNum();
    return i && q !== null && q > 0 ? calcularPorQuantidade(i, q) : null;
  });

  /** Entrada pronta para salvar, ou a mensagem do primeiro problema. */
  protected readonly entrada = computed<{ ok: true; valor: AlimentoEntrada } | { ok: false; erro: string }>(() => {
    const data = deDatetimeLocal(this.dataHora());
    if (!data) return { ok: false, erro: 'Informe a data e a hora.' };
    let valor: AlimentoEntrada;

    if (this.etapa() === 'catalogo') {
      const i = this.item();
      const q = this.quantidadeNum();
      if (!i) return { ok: false, erro: 'Escolha um alimento.' };
      if (q === null || q <= 0 || q > QUANTIDADE_MAX_G) {
        return { ok: false, erro: `Informe a quantidade em ${i.unidade} (até ${QUANTIDADE_MAX_G}).` };
      }
      const v = calcularPorQuantidade(i, q);
      valor = {
        tipo: this.tipo(),
        nome: i.nome,
        quantidade: descreverQuantidade(i, q, this.porcoes()),
        ...v,
        dataRegistro: data,
        idCatalogo: i.id,
        gramas: q,
      };
    } else {
      const cal = lerCalorias(this.calorias());
      if (cal === null) return { ok: false, erro: 'Informe as calorias com um número inteiro (ex.: 350).' };
      const p = lerMacro(this.proteinas());
      const c = lerMacro(this.carboidratos());
      const g = lerMacro(this.gorduras());
      if (p === null || c === null || g === null) {
        return { ok: false, erro: 'Macronutrientes: use números com até 1 casa decimal (ex.: 12,5).' };
      }
      valor = {
        tipo: this.tipo(),
        nome: this.nome(),
        quantidade: this.quantidade() || null,
        calorias: cal,
        proteinas: p ?? null,
        carboidratos: c ?? null,
        gorduras: g ?? null,
        dataRegistro: data,
        idCatalogo: null,
        gramas: null,
      };
    }
    const invalido = validarAlimentoEntrada(valor);
    return invalido ? { ok: false, erro: invalido } : { ok: true, valor };
  });

  protected readonly erroCampos = computed(() => {
    const e = this.entrada();
    return e.ok ? null : e.erro;
  });

  constructor() {
    // Busca no catálogo com atraso, ignorando respostas fora de ordem.
    effect((onCleanup) => {
      const termo = this.termo().trim();
      if (this.etapa() !== 'busca' || termo.length < 2) {
        this.resultados.set([]);
        this.buscando.set(false);
        this.erroBusca.set(null);
        return;
      }
      const seq = ++this.seqBusca;
      this.buscando.set(true);
      const timer = setTimeout(async () => {
        try {
          const lista = await this.catalogo.buscar(termo);
          if (seq !== this.seqBusca) return;
          this.resultados.set(lista);
          this.erroBusca.set(null);
        } catch (e) {
          if (seq !== this.seqBusca) return;
          this.resultados.set([]);
          this.erroBusca.set(e instanceof Error ? e.message : 'Não foi possível buscar no catálogo.');
        } finally {
          if (seq === this.seqBusca) this.buscando.set(false);
        }
      }, ATRASO_BUSCA_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  ngOnInit(): void {
    void this.catalogo.prepararSessao();
    const r = this.registro();
    if (r) {
      this.tipo.set(defRefeicao(r.tipo_refeicao)?.codigo ?? 'lanche');
      this.dataHora.set(paraDatetimeLocal(new Date(r.data_registro)));
      if (r.id_catalogo && r.gramas) {
        void this.abrirDoCatalogo(r.id_catalogo, r.gramas, () => this.preencherManual(r));
      } else {
        this.preencherManual(r);
      }
      return;
    }
    const agora = new Date();
    const hoje = this.dia() === chaveDiaLocal(agora);
    this.tipo.set(this.tipoInicial() ?? refeicaoPorHorario(agora));
    this.dataHora.set(paraDatetimeLocal(hoje ? agora : dataNaRefeicao(this.dia(), this.tipo())));
  }

  protected escolherTipo(t: TipoRefeicao): void {
    this.tipo.set(t);
    // Em outro dia, o horário acompanha a refeição escolhida.
    if (!this.edicao() && this.dia() !== chaveDiaLocal(new Date())) {
      this.dataHora.set(paraDatetimeLocal(dataNaRefeicao(this.dia(), t)));
    }
  }

  // ─── Navegação entre etapas ─────────────────────────────────

  protected escolherItem(i: CatalogoAlimento, quantidade?: number): void {
    this.item.set(i);
    if (quantidade) {
      this.qtdTexto.set(formatarNumero(quantidade));
      this.porcoes.set(null);
    } else if (i.porcao_quantidade) {
      this.usarPorcao(1, i);
    } else {
      this.qtdTexto.set('100');
      this.porcoes.set(null);
    }
    this.tentou.set(false);
    this.etapa.set('catalogo');
  }

  protected escolherRecente(s: SugestaoAlimento): void {
    if (s.id_catalogo && s.gramas) {
      void this.abrirDoCatalogo(s.id_catalogo, s.gramas, () => this.preencherManual(s));
      return;
    }
    this.preencherManual(s);
  }

  protected irParaManual(): void {
    if (!this.nome() && this.termo().trim()) this.nome.set(this.termo().trim());
    this.tentou.set(false);
    this.etapa.set('manual');
  }

  protected abrirLeitor(): void {
    this.erroCodigo.set(null);
    this.etapa.set('leitor');
  }

  /** Código lido: catálogo de vocês → Open Food Facts → cadastro com o código. */
  protected async aoLerCodigo(codigo: string): Promise<void> {
    this.etapa.set('busca');
    this.buscandoCodigo.set(true);
    try {
      const r = await this.catalogo.buscarPorCodigo(codigo);
      switch (r.tipo) {
        case 'catalogo':
          this.escolherItem(r.item);
          break;
        case 'externo':
          this.irParaCadastro(null, r.preenchimento);
          break;
        case 'nao_encontrado':
          this.irParaCadastro(null, preenchimentoVazio(codigo));
          break;
        default:
          this.erroCodigo.set(r.erro);
      }
    } finally {
      this.buscandoCodigo.set(false);
    }
  }

  protected irParaCadastro(item: CatalogoAlimento | null = null, preenchimento: PreenchimentoCatalogo | null = null): void {
    this.preenchimento.set(item ? null : preenchimento);
    this.itemEmEdicao.set(item);
    this.etapa.set('cadastro');
  }

  protected voltarParaBusca(): void {
    this.item.set(null);
    this.tentou.set(false);
    this.erro.set(null);
    this.etapa.set('busca');
  }

  protected aoSalvarItem(i: CatalogoAlimento): void {
    this.escolherItem(i);
  }

  protected aoExcluirItem(): void {
    this.voltarParaBusca();
    this.resultados.set([]);
    // Força nova busca com o mesmo termo.
    const t = this.termo();
    this.termo.set('');
    this.termo.set(t);
  }

  protected cancelarCadastro(): void {
    this.etapa.set(this.item() ? 'catalogo' : 'busca');
  }

  // ─── Quantidade (catálogo) ───────────────────────────────────

  protected usarPorcao(multiplo: number, i: CatalogoAlimento | null = this.item()): void {
    if (!i?.porcao_quantidade) return;
    this.porcoes.set(multiplo);
    this.qtdTexto.set(formatarNumero(Math.round(i.porcao_quantidade * multiplo * 10) / 10));
  }

  protected digitarQuantidade(v: string): void {
    this.qtdTexto.set(v);
    this.porcoes.set(null);
  }

  protected rotuloMultiplo(m: number): string {
    return m === 0.5 ? '½' : `${m}×`;
  }

  // ─── Salvar ──────────────────────────────────────────────────

  protected async salvar(): Promise<void> {
    if (this.etapa() !== 'catalogo' && this.etapa() !== 'manual') return;
    this.tentou.set(true);
    this.erro.set(null);
    const e = this.entrada();
    if (!e.ok) return;

    const r = this.registro();
    this.salvando.set(true);
    try {
      const res = r ? await this.alimentacao.atualizar(r.id, e.valor) : await this.alimentacao.criar(e.valor);
      if (!res.ok) {
        this.erro.set(res.erro);
        return;
      }
      avisarSucesso(
        this.alertaService,
        r ? 'Alimento atualizado' : 'Alimento registrado',
        `${e.valor.nome.trim()} · ${e.valor.calorias} kcal ${r ? 'salvo' : 'registrado'} com sucesso.`,
        res,
      );
      this.salvo.emit();
    } finally {
      this.salvando.set(false);
    }
  }

  // ─── Auxiliares ─────────────────────────────────────────────

  private async abrirDoCatalogo(id: string, gramas: number, seFalhar: () => void): Promise<void> {
    this.carregandoItem.set(true);
    try {
      const i = await this.catalogo.obter(id);
      if (i) this.escolherItem(i, gramas);
      else seFalhar(); // item excluído do catálogo: segue com os valores gravados
    } finally {
      this.carregandoItem.set(false);
    }
  }

  private preencherManual(
    s: Pick<AlimentoRegistro, 'nome' | 'quantidade' | 'calorias' | 'proteinas' | 'carboidratos' | 'gorduras'>,
  ): void {
    this.nome.set(s.nome);
    this.quantidade.set(s.quantidade ?? '');
    this.calorias.set(String(s.calorias));
    this.proteinas.set(fmtNum(s.proteinas));
    this.carboidratos.set(fmtNum(s.carboidratos));
    this.gorduras.set(fmtNum(s.gorduras));
    this.mostrarMacros.set(s.proteinas !== null || s.carboidratos !== null || s.gorduras !== null);
    this.tentou.set(false);
    this.etapa.set('manual');
  }
}
