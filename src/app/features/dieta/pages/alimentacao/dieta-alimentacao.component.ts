import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { AlimentoRegistro, TipoRefeicao } from '@app/shared/models/dieta';
import { DietaCaloriasMetaFormComponent } from '../../components/metas/calorias-meta-form/dieta-calorias-meta-form.component';
import { DietaAlimentoFormComponent } from '../../components/alimentacao/alimento-form/dieta-alimento-form.component';
import { DietaPageHeaderComponent } from '../../components/page-header/dieta-page-header.component';
import { DietaSecaoEstadoComponent } from '../../components/secao-estado/dieta-secao-estado.component';
import { DietaSheetComponent } from '../../components/sheet/dieta-sheet.component';
import { DietaAguaCardComponent } from '../../components/agua/agua-card/dieta-agua-card.component';
import { DietaCardapioPainelComponent } from '../../components/cardapio/cardapio-painel/dieta-cardapio-painel.component';
import { DietaAlimentacaoService } from '../../services/dieta-alimentacao.service';
import {
  REFEICOES,
  RefeicaoParaRepetir,
  agruparPorRefeicao,
  alimentosDoDia,
  defRefeicao,
  deslocarDia,
  montarCopias,
  refeicaoParaRepetir,
  totalizar,
} from '../../utils/dieta-alimentacao';
import { avisarSucesso } from '../../utils/dieta-feedback';
import { formatarNumero } from '../../utils/dieta-catalogo';
import { chaveDiaLocal, formatarInteiro } from '../../utils/dieta-datas';

type Painel =
  | { modo: 'novo'; tipo: TipoRefeicao | null }
  | { modo: 'editar'; registro: AlimentoRegistro }
  | { modo: 'meta' };

const fmtDia = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
const fmtHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const fmtSemana = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });

/** Alimentação — refeições de um dia, calorias contra a meta, cadastro/edição/exclusão. */
@Component({
  selector: 'app-dieta-alimentacao',
  standalone: true,
  imports: [
    DietaCardapioPainelComponent,
    DietaPageHeaderComponent,
    DietaSecaoEstadoComponent,
    DietaSheetComponent,
    DietaAlimentoFormComponent,
    DietaCaloriasMetaFormComponent,
    DietaAguaCardComponent,
  ],
  templateUrl: './dieta-alimentacao.component.html',
  styleUrl: './dieta-alimentacao.component.scss',
})
export class DietaAlimentacaoComponent implements OnInit {
  private readonly alimentacao = inject(DietaAlimentacaoService);
  private readonly alertaService = inject(AlertaService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly historico = this.alimentacao.historico.estado;
  readonly resumo = this.alimentacao.resumo.estado;

  /** Aba: diário (o que comeu) ou cardápio (o que planeja). ?aba=cardapio */
  readonly aba = signal<'diario' | 'cardapio'>('diario');
  readonly dia = signal(chaveDiaLocal(new Date()));
  readonly painel = signal<Painel | null>(null);
  readonly excluindoId = signal<string | null>(null);
  readonly repetindo = signal<TipoRefeicao | null>(null);

  readonly ehHoje = computed(() => this.dia() === chaveDiaLocal(new Date()));
  readonly tituloDia = computed(() => {
    const hoje = chaveDiaLocal(new Date());
    if (this.dia() === hoje) return 'Hoje';
    if (this.dia() === deslocarDia(hoje, -1)) return 'Ontem';
    const [y, m, d] = this.dia().split('-').map(Number) as [number, number, number];
    return fmtDia.format(new Date(y, m - 1, d));
  });

  readonly doDia = computed(() => alimentosDoDia(this.historico().dados ?? [], this.dia()));
  readonly totais = computed(() => totalizar(this.doDia()));
  readonly grupos = computed(() => agruparPorRefeicao(this.doDia()));
  /** Para cada refeição vazia no dia: a mesma refeição mais recente para repetir. */
  readonly paraRepetir = computed(() => {
    const historico = this.historico().dados ?? [];
    const doDia = this.doDia();
    const mapa = new Map<TipoRefeicao, RefeicaoParaRepetir>();
    for (const def of REFEICOES) {
      if (doDia.some((r) => (defRefeicao(r.tipo_refeicao)?.codigo ?? 'lanche') === def.codigo)) continue;
      const r = refeicaoParaRepetir(historico, this.dia(), def.codigo);
      if (r) mapa.set(def.codigo, r);
    }
    return mapa;
  });

  readonly metaCalorias = computed(() => this.resumo().dados?.metaCalorias ?? null);
  readonly metaProteinas = computed(() => this.resumo().dados?.metaProteinas ?? null);
  readonly progressoProteina = computed(() => {
    const meta = this.metaProteinas();
    if (!meta) return null;
    const total = this.totais().proteinas;
    return { total, meta, largura: Math.min(100, Math.round((total / meta) * 100)), atingida: total >= meta };
  });

  readonly progresso = computed(() => {
    const meta = this.metaCalorias();
    const total = this.totais().calorias;
    if (!meta) return null;
    const pct = Math.round((total / meta) * 100);
    return { pct, largura: Math.min(100, pct), restante: meta - total, acima: total > meta };
  });

  protected readonly fmt = formatarInteiro;
  /** Decimais em pt-BR (12,5). */
  protected readonly dec = formatarNumero;
  protected readonly hora = (iso: string) => fmtHora.format(new Date(iso));

  readonly tituloPainel = computed(() => {
    const p = this.painel();
    if (!p) return '';
    if (p.modo === 'meta') return 'Meta diária de calorias';
    if (p.modo === 'editar') return 'Editar alimento';
    return p.tipo ? `Adicionar · ${defRefeicao(p.tipo)?.rotulo}` : 'Adicionar alimento';
  });

  ngOnInit(): void {
    if (this.route.snapshot.queryParamMap.get('aba') === 'cardapio') this.aba.set('cardapio');
    void this.alimentacao.historico.carregar();
    void this.alimentacao.resumo.carregar();

    if (this.route.snapshot.queryParamMap.get('acao') === 'registrar') {
      this.painel.set({ modo: 'novo', tipo: null });
      void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }
  }

  trocarAba(aba: 'diario' | 'cardapio'): void {
    this.aba.set(aba);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { aba: aba === 'cardapio' ? 'cardapio' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  recarregar(): void {
    void this.alimentacao.historico.carregar(true);
    void this.alimentacao.resumo.carregar(true);
  }

  mudarDia(delta: number): void {
    const novo = deslocarDia(this.dia(), delta);
    if (novo > chaveDiaLocal(new Date())) return;
    this.dia.set(novo);
  }

  irParaHoje(): void {
    this.dia.set(chaveDiaLocal(new Date()));
  }

  abrirNovo(tipo: TipoRefeicao | null = null): void {
    this.painel.set({ modo: 'novo', tipo });
  }

  abrirEdicao(registro: AlimentoRegistro): void {
    this.painel.set({ modo: 'editar', registro });
  }

  abrirMeta(): void {
    this.painel.set({ modo: 'meta' });
  }

  fecharPainel(): void {
    this.painel.set(null);
  }

  registroEmEdicao(): AlimentoRegistro | null {
    const p = this.painel();
    return p?.modo === 'editar' ? p.registro : null;
  }

  tipoNovo(): TipoRefeicao | null {
    const p = this.painel();
    return p?.modo === 'novo' ? p.tipo : null;
  }

  /** "ontem", "anteontem" ou o dia da semana ("de segunda"). */
  rotuloOrigem(diaOrigem: string): string {
    if (diaOrigem === deslocarDia(this.dia(), -1)) return this.ehHoje() ? 'de ontem' : 'do dia anterior';
    const [y, m, d] = diaOrigem.split('-').map(Number) as [number, number, number];
    return 'de ' + fmtSemana.format(new Date(y, m - 1, d)).replace('-feira', '');
  }

  async repetir(tipo: TipoRefeicao): Promise<void> {
    const origem = this.paraRepetir().get(tipo);
    if (!origem || this.repetindo()) return;
    this.repetindo.set(tipo);
    try {
      const res = await this.alimentacao.copiar(montarCopias(origem.itens, this.dia(), tipo));
      if (!res.ok) {
        this.alertaService.erro('Não foi possível repetir', res.erro);
        return;
      }
      const qtd = origem.itens.length;
      avisarSucesso(
        this.alertaService,
        'Refeição repetida',
        `${defRefeicao(tipo)?.rotulo}: ${qtd} ${qtd === 1 ? 'item registrado' : 'itens registrados'} (${this.fmt(origem.calorias)} kcal).`,
        res,
      );
    } finally {
      this.repetindo.set(null);
    }
  }

  confirmarExclusao(r: AlimentoRegistro): void {
    this.alertaService.confirmar(
      'Excluir alimento',
      `Excluir ${r.nome} (${r.calorias} kcal)? Esta ação não pode ser desfeita.`,
      (ok) => {
        if (ok) void this.excluir(r);
      },
    );
  }

  private async excluir(r: AlimentoRegistro): Promise<void> {
    this.excluindoId.set(r.id);
    try {
      // A lista só muda depois da confirmação do banco (recarga no serviço).
      const res = await this.alimentacao.excluir(r.id);
      if (res.ok) this.alertaService.sucesso('Alimento excluído', 'O registro foi removido.');
      else this.alertaService.erro('Não foi possível excluir', res.erro);
    } finally {
      this.excluindoId.set(null);
    }
  }
}
