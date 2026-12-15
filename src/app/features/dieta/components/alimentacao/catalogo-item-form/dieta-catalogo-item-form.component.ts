import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertaService } from '@app/core/services/alerta.service';
import { CatalogoAlimento, CatalogoEntrada, CategoriaCatalogo } from '@app/shared/models/dieta';
import { DietaCatalogoService } from '../../../services/dieta-catalogo.service';
import { PreenchimentoCatalogo } from '../../../utils/dieta-codigo-barras';
import { avisarSucesso } from '../../../utils/dieta-feedback';
import {
  CATALOGO_NOME_MAX,
  CATEGORIAS_CATALOGO,
  PORCAO_NOME_MAX,
  formatarNumero,
  lerDecimal,
  validarCatalogoEntrada,
} from '../../../utils/dieta-catalogo';

const txt = (n: number | null) => (n === null ? '' : formatarNumero(n));

/**
 * Cadastro/edição de um alimento no catálogo compartilhado.
 * Valores sempre por 100 g (ou 100 ml), como nos rótulos e na TACO.
 */
@Component({
  selector: 'app-dieta-catalogo-item-form',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './dieta-catalogo-item-form.component.html',
  styles: `
    .unidade { min-height: 44px; }
    .valor { font-weight: 700; }
    .aviso { background: #fffbeb; border: 1px solid #fde68a; border-radius: 1rem; }
    .acao { min-height: 48px; }
    .link-voltar { color: #b45309; text-decoration: none; }
  `,
})
export class DietaCatalogoItemFormComponent implements OnInit {
  private readonly catalogo = inject(DietaCatalogoService);
  private readonly alertaService = inject(AlertaService);

  /** Item em edição (só itens do próprio usuário); nulo para novo. */
  readonly item = input<CatalogoAlimento | null>(null);
  /** Nome digitado na busca, para já vir preenchido. */
  readonly nomeInicial = input('');
  /** Dados vindos da leitura do código de barras (novo item). */
  readonly preenchimento = input<PreenchimentoCatalogo | null>(null);
  readonly salvo = output<CatalogoAlimento>();
  readonly excluido = output<void>();
  readonly cancelado = output<void>();

  protected readonly categorias = CATEGORIAS_CATALOGO;
  protected readonly NOME_MAX = CATALOGO_NOME_MAX;
  protected readonly PORCAO_NOME_MAX = PORCAO_NOME_MAX;

  protected readonly nome = signal('');
  protected readonly categoria = signal<CategoriaCatalogo>('outros');
  protected readonly unidade = signal<'g' | 'ml'>('g');
  protected readonly kcal = signal('');
  protected readonly proteinas = signal('');
  protected readonly carboidratos = signal('');
  protected readonly gorduras = signal('');
  protected readonly porcaoNome = signal('');
  protected readonly porcaoQtd = signal('');

  protected readonly salvando = signal(false);
  protected readonly tentou = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly duplicado = signal<CatalogoAlimento | null>(null);

  protected readonly edicao = computed(() => !!this.item());

  /** Entrada montada a partir dos campos, ou a mensagem do primeiro problema. */
  protected readonly entrada = computed<{ ok: true; valor: CatalogoEntrada } | { ok: false; erro: string }>(() => {
    const kcal = lerDecimal(this.kcal());
    if (kcal === null) return { ok: false, erro: `Informe as calorias por 100 ${this.unidade()} (ex.: 128).` };
    const macro = (t: string) => (t.trim() === '' ? undefined : lerDecimal(t));
    const p = macro(this.proteinas());
    const c = macro(this.carboidratos());
    const g = macro(this.gorduras());
    if (p === null || c === null || g === null) return { ok: false, erro: 'Macronutrientes: use números com até 1 casa decimal.' };
    const temPorcaoQtd = this.porcaoQtd().trim() !== '';
    const pq = temPorcaoQtd ? lerDecimal(this.porcaoQtd()) : null;
    if (temPorcaoQtd && pq === null) return { ok: false, erro: 'Quantidade da porção inválida.' };
    const valor: CatalogoEntrada = {
      nome: this.nome(),
      categoria: this.categoria(),
      unidade: this.unidade(),
      kcal100: kcal,
      proteinas100: p ?? null,
      carboidratos100: c ?? null,
      gorduras100: g ?? null,
      porcaoNome: this.porcaoNome().trim() || null,
      porcaoQuantidade: pq,
    };
    const invalido = validarCatalogoEntrada(valor);
    return invalido ? { ok: false, erro: invalido } : { ok: true, valor };
  });

  protected readonly erroCampos = computed(() => {
    const e = this.entrada();
    return e.ok ? null : e.erro;
  });

  ngOnInit(): void {
    const i = this.item();
    if (!i) {
      this.nome.set(this.nomeInicial().trim());
      const p = this.preenchimento();
      if (p) {
        if (p.nome) this.nome.set(p.nome);
        this.categoria.set('industrializados');
        this.unidade.set(p.unidade);
        this.kcal.set(txt(p.kcal100));
        this.proteinas.set(txt(p.proteinas100));
        this.carboidratos.set(txt(p.carboidratos100));
        this.gorduras.set(txt(p.gorduras100));
        this.porcaoNome.set(p.porcaoNome ?? '');
        this.porcaoQtd.set(txt(p.porcaoQuantidade));
      }
      return;
    }
    this.nome.set(i.nome);
    this.categoria.set((CATEGORIAS_CATALOGO.find((c) => c.codigo === i.categoria)?.codigo ?? 'outros'));
    this.unidade.set(i.unidade);
    this.kcal.set(txt(i.kcal_100));
    this.proteinas.set(txt(i.proteinas_100));
    this.carboidratos.set(txt(i.carboidratos_100));
    this.gorduras.set(txt(i.gorduras_100));
    this.porcaoNome.set(i.porcao_nome ?? '');
    this.porcaoQtd.set(txt(i.porcao_quantidade));
  }

  protected async salvar(): Promise<void> {
    this.tentou.set(true);
    this.erro.set(null);
    this.duplicado.set(null);
    const e = this.entrada();
    if (!e.ok) return;

    this.salvando.set(true);
    try {
      const atual = this.item();
      const existente = await this.catalogo.existeNome(e.valor.nome, atual?.id);
      if (existente) {
        this.duplicado.set(existente);
        return;
      }
      const res = atual
        ? await this.catalogo.atualizar(atual.id, e.valor)
        : await this.catalogo.criar(e.valor, this.preenchimento()?.codigoBarras ?? null);
      if (!res.ok) {
        this.erro.set(res.erro);
        return;
      }
      avisarSucesso(
        this.alertaService,
        atual ? 'Alimento atualizado' : 'Alimento cadastrado',
        atual
          ? `${res.item.nome} foi atualizado no catálogo.`
          : `${res.item.nome} agora está no catálogo e pode ser usado por todos.`,
        res,
      );
      this.salvo.emit(res.item);
    } finally {
      this.salvando.set(false);
    }
  }

  /** Usa o item que já existe em vez de cadastrar um duplicado. */
  protected usarExistente(): void {
    const d = this.duplicado();
    if (d) this.salvo.emit(d);
  }

  protected excluir(): void {
    const i = this.item();
    if (!i) return;
    this.alertaService.confirmar(
      'Excluir do catálogo',
      `Excluir "${i.nome}" do catálogo? Ninguém mais poderá usá-lo. O que já foi registrado continua no histórico de cada pessoa.`,
      (ok) => {
        if (ok) void this.executarExclusao(i.id);
      },
    );
  }

  private async executarExclusao(id: string): Promise<void> {
    this.salvando.set(true);
    try {
      const res = await this.catalogo.excluir(id);
      if (!res.ok) {
        this.erro.set(res.erro);
        return;
      }
      this.alertaService.sucesso('Alimento excluído', 'O alimento foi removido do catálogo.');
      this.excluido.emit();
    } finally {
      this.salvando.set(false);
    }
  }
}
