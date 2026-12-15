import { Component, OnInit, computed, effect, inject, input, output, signal } from '@angular/core';
import { CatalogoAlimento, TipoRefeicao } from '@app/shared/models/dieta';
import { DietaAlimentacaoService } from '../../../services/dieta-alimentacao.service';
import { DietaCardapioService } from '../../../services/dieta-cardapio.service';
import { DietaCatalogoService } from '../../../services/dieta-catalogo.service';
import { entradaDoCatalogo } from '../../../utils/dieta-cardapio';
import { REFEICOES, sugerirAlimentos } from '../../../utils/dieta-alimentacao';
import { QUANTIDADE_MAX_G, calcularPorQuantidade, formatarNumero, lerDecimal, seloOrigem } from '../../../utils/dieta-catalogo';

const ATRASO_BUSCA_MS = 300;
const MULTIPLOS = [0.5, 1, 2, 3];

/** Inclui um alimento do catálogo numa refeição do cardápio. */
@Component({
  selector: 'app-dieta-cardapio-item-form',
  standalone: true,
  template: `
    <div class="refeicoes mb-3" role="radiogroup" aria-label="Refeição">
      @for (r of refeicoes; track r.codigo) {
        <button type="button" role="radio" class="refeicao" [class.refeicao--ativa]="tipo() === r.codigo"
          [attr.aria-checked]="tipo() === r.codigo" (click)="tipo.set(r.codigo)">
          <i [class]="'bi ' + r.icone" aria-hidden="true"></i><span>{{ r.rotulo }}</span>
        </button>
      }
    </div>

    @if (item(); as i) {
      <div class="escolhido mb-3">
        <div class="d-flex align-items-start gap-2">
          <div class="flex-grow-1 min-w-0">
            <p class="fw-bold mb-0">{{ i.nome }}</p>
            <small class="text-muted">{{ fmt(i.kcal_100) }} kcal em 100 {{ i.unidade }} · {{ selo(i.origem) }}</small>
          </div>
          <button type="button" class="btn btn-light btn-sm rounded-pill" (click)="item.set(null)">Trocar</button>
        </div>
      </div>

      @if (i.porcao_quantidade) {
        <p class="small fw-semibold text-muted mb-1">{{ i.porcao_nome }} ({{ fmt(i.porcao_quantidade) }} {{ i.unidade }})</p>
        <div class="d-flex gap-2 mb-2">
          @for (m of multiplos; track m) {
            <button type="button" class="btn porcao flex-fill" [class.porcao--ativa]="porcoes() === m" (click)="usarPorcao(m)">
              {{ m === 0.5 ? '½' : m + '×' }}
            </button>
          }
        </div>
      }
      <label for="cardQtd" class="small fw-semibold text-muted mb-1">Quantidade ({{ i.unidade }})</label>
      <input id="cardQtd" type="text" inputmode="decimal" class="form-control rounded-4 mb-2 qtd" [class.is-invalid]="tentou() && !qtdValida()"
        [value]="qtdTexto()" (input)="qtdTexto.set($any($event.target).value); porcoes.set(null)" />
      @if (calculado(); as c) {
        <p class="small mb-3"><strong>{{ c.calorias }} kcal</strong>@if (c.proteinas !== null) { · {{ fmt(c.proteinas) }} g de proteína }</p>
      } @else if (tentou()) {
        <p class="small text-danger mb-3">Informe a quantidade (até {{ max }} {{ i.unidade }}).</p>
      }

      @if (erro(); as e) {
        <div class="alert alert-danger rounded-4 py-2 small" role="alert">{{ e }}</div>
      }
      <div class="d-flex gap-2">
        <button type="button" class="btn btn-light rounded-pill fw-semibold flex-fill acao" (click)="cancelado.emit()" [disabled]="salvando()">Cancelar</button>
        <button type="button" class="btn btn-success rounded-pill fw-bold flex-fill acao" (click)="salvar()" [disabled]="salvando()">
          @if (salvando()) { <span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> } @else { <i class="bi bi-plus-lg me-1" aria-hidden="true"></i> }
          Adicionar
        </button>
      </div>
    } @else {
      <div class="busca mb-2">
        <i class="bi bi-search busca-icone" aria-hidden="true"></i>
        <input type="search" class="form-control rounded-4 busca-input" placeholder="Buscar alimento (ex.: arroz, frango)"
          aria-label="Buscar alimento" [value]="termo()" (input)="termo.set($any($event.target).value)" />
      </div>

      @if (frequentes().length) {
        <p class="lista-titulo">Seus frequentes</p>
        <div class="lista mb-2">
          @for (s of frequentes(); track s.nome) {
            <button type="button" class="opcao" (click)="abrirFrequente(s.id_catalogo!, s.gramas!)">
              <i class="bi bi-clock-history opcao-icone" aria-hidden="true"></i>
              <span class="flex-grow-1 min-w-0 text-truncate">{{ s.nome }}@if (s.quantidade) {<span class="text-muted"> · {{ s.quantidade }}</span>}</span>
              <span class="opcao-kcal">{{ s.calorias }} kcal</span>
            </button>
          }
        </div>
      }

      @if (termo().trim().length >= 2) {
        <p class="lista-titulo">Catálogo</p>
        @if (buscando() && !resultados().length) {
          <p class="small text-muted px-2"><span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> Buscando…</p>
        } @else if (erroBusca()) {
          <p class="small text-danger px-2">{{ erroBusca() }}</p>
        } @else if (!resultados().length) {
          <p class="small text-muted px-2">Nada encontrado. Cadastre o alimento pela aba Diário e ele aparece aqui.</p>
        } @else {
          <div class="lista">
            @for (r of resultados(); track r.id) {
              <button type="button" class="opcao" (click)="escolher(r)">
                <span class="flex-grow-1 min-w-0 text-truncate">{{ r.nome }}</span>
                <span class="opcao-kcal">{{ fmt(r.kcal_100) }} kcal/100{{ r.unidade }}</span>
              </button>
            }
          </div>
        }
      } @else if (!frequentes().length) {
        <p class="small text-muted px-1">Digite pelo menos 2 letras.</p>
      }
      <button type="button" class="btn btn-light rounded-pill fw-semibold w-100 mt-3 acao" (click)="cancelado.emit()">Cancelar</button>
    }
  `,
  styles: `
    .refeicoes { display: flex; gap: 0.35rem; overflow-x: auto; scrollbar-width: none; }
    .refeicao { flex: none; display: inline-flex; align-items: center; gap: 0.35rem; min-height: 40px; padding: 0 0.8rem; border: 1px solid #e2e8f0; border-radius: 999px; background: #fff; font-size: 0.8rem; font-weight: 600; color: #475569; }
    .refeicao--ativa { border-color: var(--dieta-accent, #059669); background: #ecfdf5; color: #047857; }
    .busca { position: relative; }
    .busca-icone { position: absolute; left: 0.9rem; top: 50%; transform: translateY(-50%); color: #94a3b8; }
    .busca-input { min-height: 48px; padding-left: 2.4rem; }
    .lista-titulo { margin: 0.5rem 0 0.25rem; padding: 0 0.25rem; font-size: 0.7rem; font-weight: 700; text-transform: uppercase; color: #94a3b8; }
    .lista { display: flex; flex-direction: column; gap: 0.25rem; }
    .opcao { display: flex; align-items: center; gap: 0.6rem; min-height: 48px; padding: 0.45rem 0.7rem; border: 0; border-radius: 0.8rem; background: #f8fafc; text-align: left; }
    .opcao-icone { color: #94a3b8; }
    .opcao-kcal { flex-shrink: 0; font-weight: 700; font-size: 0.8rem; color: #b45309; }
    .escolhido { background: #f8fafc; border-radius: 1rem; padding: 0.75rem; }
    .porcao { min-height: 44px; border: 1px solid #e2e8f0; border-radius: 0.8rem; font-weight: 700; background: #fff; }
    .porcao--ativa { border-color: var(--dieta-accent, #059669); background: #ecfdf5; color: #047857; }
    .qtd { min-height: 48px; font-size: 1.1rem; font-weight: 700; }
    .acao { min-height: 48px; }
  `,
})
export class DietaCardapioItemFormComponent implements OnInit {
  private readonly cardapio = inject(DietaCardapioService);
  private readonly catalogo = inject(DietaCatalogoService);
  private readonly alimentacao = inject(DietaAlimentacaoService);

  readonly dia = input.required<string>();
  readonly tipoInicial = input<TipoRefeicao>('almoco');
  readonly salvo = output<void>();
  readonly cancelado = output<void>();

  protected readonly refeicoes = REFEICOES;
  protected readonly multiplos = MULTIPLOS;
  protected readonly max = QUANTIDADE_MAX_G;
  protected readonly fmt = formatarNumero;
  protected readonly selo = seloOrigem;

  protected readonly tipo = signal<TipoRefeicao>('almoco');
  protected readonly termo = signal('');
  protected readonly resultados = signal<CatalogoAlimento[]>([]);
  protected readonly buscando = signal(false);
  protected readonly erroBusca = signal<string | null>(null);
  protected readonly item = signal<CatalogoAlimento | null>(null);
  protected readonly qtdTexto = signal('');
  protected readonly porcoes = signal<number | null>(null);
  protected readonly tentou = signal(false);
  protected readonly salvando = signal(false);
  protected readonly erro = signal<string | null>(null);
  private seqBusca = 0;

  /** Alimentos do catálogo que você mais registra (com a quantidade de costume). */
  protected readonly frequentes = computed(() => {
    const historico = this.alimentacao.historico.estado().dados ?? [];
    return sugerirAlimentos(historico, this.termo().trim(), this.termo().trim() ? 3 : 5).filter((s) => s.id_catalogo && s.gramas);
  });

  protected readonly qtd = computed(() => lerDecimal(this.qtdTexto()));
  protected readonly qtdValida = computed(() => {
    const q = this.qtd();
    return q !== null && q > 0 && q <= QUANTIDADE_MAX_G;
  });
  protected readonly calculado = computed(() => {
    const i = this.item();
    return i && this.qtdValida() ? calcularPorQuantidade(i, this.qtd()!) : null;
  });

  constructor() {
    effect((onCleanup) => {
      const termo = this.termo().trim();
      if (this.item() || termo.length < 2) {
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
    this.tipo.set(this.tipoInicial());
    void this.catalogo.prepararSessao();
    void this.alimentacao.historico.carregar();
  }

  protected escolher(i: CatalogoAlimento, gramas?: number): void {
    this.item.set(i);
    this.tentou.set(false);
    this.erro.set(null);
    if (gramas) {
      this.qtdTexto.set(formatarNumero(gramas));
      this.porcoes.set(null);
    } else if (i.porcao_quantidade) {
      this.usarPorcao(1, i);
    } else {
      this.qtdTexto.set('100');
      this.porcoes.set(null);
    }
  }

  protected async abrirFrequente(idCatalogo: string, gramas: number): Promise<void> {
    const i = await this.catalogo.obter(idCatalogo);
    if (i) this.escolher(i, gramas);
    else this.erroBusca.set('Esse alimento saiu do catálogo. Busque outro.');
  }

  protected usarPorcao(m: number, i: CatalogoAlimento | null = this.item()): void {
    if (!i?.porcao_quantidade) return;
    this.porcoes.set(m);
    this.qtdTexto.set(formatarNumero(Math.round(i.porcao_quantidade * m * 10) / 10));
  }

  protected async salvar(): Promise<void> {
    this.tentou.set(true);
    const i = this.item();
    if (!i || !this.qtdValida()) return;
    this.salvando.set(true);
    this.erro.set(null);
    try {
      const res = await this.cardapio.adicionar([entradaDoCatalogo(i, this.qtd()!, this.porcoes(), this.dia(), this.tipo())]);
      if (!res.ok) {
        this.erro.set(res.erro);
        return;
      }
      this.salvo.emit();
    } finally {
      this.salvando.set(false);
    }
  }
}
