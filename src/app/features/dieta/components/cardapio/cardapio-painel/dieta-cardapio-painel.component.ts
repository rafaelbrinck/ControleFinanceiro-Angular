import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { ListaComprasService } from '@app/features/contas-casa/services/lista-compras.service';
import { TipoRefeicao } from '@app/shared/models/dieta';
import { DietaAlimentacaoService } from '../../../services/dieta-alimentacao.service';
import { DietaCardapioService } from '../../../services/dieta-cardapio.service';
import {
  CardapioItem,
  RefeicaoPlanejada,
  copiarDia,
  copiarSemana,
  diasDaSemana,
  listaDoCardapio,
  paraAlimentacao,
  podeMarcarComido,
  refeicoesDoDia,
  rotuloSemana,
  segundaDe,
  totalizarPlano,
} from '../../../utils/dieta-cardapio';
import { deslocarDia } from '../../../utils/dieta-alimentacao';
import { formatarNumero } from '../../../utils/dieta-catalogo';
import { chaveDiaLocal } from '../../../utils/dieta-datas';
import { avisarSucesso } from '../../../utils/dieta-feedback';
import { DietaSecaoEstadoComponent } from '../../secao-estado/dieta-secao-estado.component';
import { DietaSheetComponent } from '../../sheet/dieta-sheet.component';
import { DietaCardapioItemFormComponent } from '../cardapio-item-form/dieta-cardapio-item-form.component';

type Painel = { modo: 'item'; tipo: TipoRefeicao } | { modo: 'copiar' };

/** Aba "Cardápio" da Alimentação: plano da semana, refeição por refeição. */
@Component({
  selector: 'app-dieta-cardapio-painel',
  standalone: true,
  imports: [DietaSecaoEstadoComponent, DietaSheetComponent, DietaCardapioItemFormComponent],
  templateUrl: './dieta-cardapio-painel.component.html',
  styleUrl: './dieta-cardapio-painel.component.scss',
})
export class DietaCardapioPainelComponent implements OnInit {
  private readonly cardapio = inject(DietaCardapioService);
  private readonly alimentacao = inject(DietaAlimentacaoService);
  private readonly lista = inject(ListaComprasService);
  private readonly alerta = inject(AlertaService);
  private readonly router = inject(Router);

  readonly metaCalorias = input<number | null>(null);
  readonly metaProteinas = input<number | null>(null);

  protected readonly estado = this.cardapio.estado;
  protected readonly hoje = chaveDiaLocal(new Date());
  protected readonly segunda = signal(segundaDe(this.hoje));
  protected readonly dia = signal(this.hoje);
  protected readonly painel = signal<Painel | null>(null);
  protected readonly ocupado = signal<string | null>(null);

  protected readonly fmt = formatarNumero;
  protected readonly rotulo = computed(() => rotuloSemana(this.segunda()));
  protected readonly ehEstaSemana = computed(() => this.segunda() === segundaDe(this.hoje));

  private readonly itens = computed<CardapioItem[]>(() => {
    const s = this.estado();
    return s.estado === 'pronto' && s.segunda === this.segunda() ? s.itens : [];
  });
  protected readonly semanaPassada = computed(() => {
    const s = this.estado();
    return s.estado === 'pronto' ? s.semanaPassada : [];
  });

  protected readonly dias = computed(() =>
    diasDaSemana(this.segunda()).map((d) => ({ ...d, kcal: totalizarPlano(this.itens().filter((i) => i.dia === d.dia)).calorias })),
  );
  protected readonly refeicoes = computed(() => refeicoesDoDia(this.itens(), this.dia()));
  protected readonly totais = computed(() => totalizarPlano(this.itens().filter((i) => i.dia === this.dia())));
  protected readonly semanaVazia = computed(() => this.itens().length === 0);
  protected readonly podeComer = computed(() => podeMarcarComido(this.dia()));

  protected readonly barraKcal = computed(() => {
    const meta = this.metaCalorias();
    if (!meta) return null;
    const pct = Math.round((this.totais().calorias / meta) * 100);
    return { pct, largura: Math.min(100, pct), acima: pct > 110 };
  });

  ngOnInit(): void {
    void this.cardapio.carregarSemana(this.segunda());
  }

  protected mudarSemana(delta: number): void {
    const nova = deslocarDia(this.segunda(), delta * 7);
    this.segunda.set(nova);
    this.dia.set(segundaDe(this.hoje) === nova ? this.hoje : nova);
    void this.cardapio.carregarSemana(nova);
  }

  protected irParaEstaSemana(): void {
    this.segunda.set(segundaDe(this.hoje));
    this.dia.set(this.hoje);
    void this.cardapio.carregarSemana(this.segunda());
  }

  protected recarregar(): void {
    void this.cardapio.carregarSemana(this.segunda());
  }

  protected abrirItem(tipo: TipoRefeicao): void {
    this.painel.set({ modo: 'item', tipo });
  }

  protected tipoDoPainel(): TipoRefeicao {
    const p = this.painel();
    return p?.modo === 'item' ? p.tipo : 'almoco';
  }

  protected async remover(i: CardapioItem): Promise<void> {
    this.ocupado.set(i.id);
    const r = await this.cardapio.remover(i.id);
    this.ocupado.set(null);
    if (!r.ok) this.alerta.erro('Não foi possível remover', r.erro);
  }

  /** "Comi isto": lança a refeição planejada na Alimentação (o XP segue as regras de sempre). */
  protected async comi(r: RefeicaoPlanejada): Promise<void> {
    if (!r.itens.length || !this.podeComer()) return;
    this.ocupado.set(r.tipo);
    try {
      const res = await this.alimentacao.copiar(paraAlimentacao(r.itens, this.dia(), r.tipo));
      if (!res.ok) {
        this.alerta.erro('Não foi possível registrar', res.erro);
        return;
      }
      avisarSucesso(this.alerta, 'Refeição registrada', `${r.rotulo}: ${this.fmt(r.calorias)} kcal no seu diário.`, res);
    } finally {
      this.ocupado.set(null);
    }
  }

  protected async copiarDiaPara(destino: string): Promise<void> {
    this.painel.set(null);
    const entradas = copiarDia(this.itens(), this.dia(), destino);
    if (!entradas.length) return;
    this.ocupado.set('copiar');
    const r = await this.cardapio.adicionar(entradas);
    this.ocupado.set(null);
    if (r.ok) {
      this.dia.set(destino);
      this.alerta.sucesso('Dia copiado', `${entradas.length} ${entradas.length === 1 ? 'item copiado' : 'itens copiados'}.`);
    } else this.alerta.erro('Não foi possível copiar', r.erro);
  }

  protected async copiarSemanaPassada(): Promise<void> {
    const entradas = copiarSemana(this.semanaPassada(), deslocarDia(this.segunda(), -7), this.segunda());
    if (!entradas.length) return;
    this.ocupado.set('copiar');
    const r = await this.cardapio.adicionar(entradas);
    this.ocupado.set(null);
    if (r.ok) this.alerta.sucesso('Semana copiada', 'O cardápio da semana passada foi repetido nesta.');
    else this.alerta.erro('Não foi possível copiar', r.erro);
  }

  protected gerarLista(): void {
    const itens = listaDoCardapio(this.itens(), this.segunda());
    if (!itens.length) return;
    this.alerta.confirmar(
      'Gerar lista de compras',
      `${itens.length} ${itens.length === 1 ? 'item vai' : 'itens vão'} para a lista da família, com as quantidades somadas da semana. ` +
        'Se você já gerou esta semana antes, os itens dela que ainda não foram comprados são trocados pelos novos.',
      async (ok) => {
        if (!ok) return;
        this.ocupado.set('lista');
        const r = await this.lista.substituirDoCardapio(this.segunda(), itens);
        this.ocupado.set(null);
        if (r.ok) void this.router.navigate(['/contas-casa/compras']);
        else this.alerta.erro('Não foi possível gerar a lista', r.erro);
      },
    );
  }
}
