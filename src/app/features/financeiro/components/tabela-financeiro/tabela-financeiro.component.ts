import { CurrencyPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { CartoesService } from '@app/core/services/cartao.service';
import { CategoriaService } from '@app/core/services/categoria.service';
import { TransacaoService } from '@app/core/services/transacao.service';
import { NegEstadoComponent } from '@app/features/negocios/components/neg-estado.component';
import { NegPageHeaderComponent } from '@app/features/negocios/components/neg-page-header.component';
import { NegSeletorMesComponent } from '@app/features/negocios/components/neg-seletor-mes.component';
import {
  FILTROS_VAZIOS,
  FiltroTipo,
  FiltrosExtrato,
  agruparPorDia,
  arvoreCategorias,
  filtrarExtrato,
  rotuloDia,
} from '@app/features/negocios/utils/negocios-extrato';
import { mesAtual, resumoCaixa } from '@app/features/negocios/utils/negocios-inicio';
import { Transacao } from '@app/shared/models/transacao';

/** Extrato do Negócios: transações do mês agrupadas por dia, com busca e filtros. */
@Component({
  selector: 'app-tabela-financeiro',
  standalone: true,
  imports: [RouterLink, CurrencyPipe, NegPageHeaderComponent, NegSeletorMesComponent, NegEstadoComponent],
  templateUrl: './tabela-financeiro.component.html',
  styleUrl: './tabela-financeiro.component.css',
})
export class TabelaFinanceiroComponent implements OnInit {
  private readonly transacaoService = inject(TransacaoService);
  private readonly categoriaService = inject(CategoriaService);
  private readonly cartoesService = inject(CartoesService);
  private readonly alerta = inject(AlertaService);

  private readonly transacoes = toSignal(this.transacaoService.transacoes$, { initialValue: [] as Transacao[] });
  private readonly categorias = toSignal(this.categoriaService.categorias$, { initialValue: [] });
  protected readonly cartoes = toSignal(this.cartoesService.cartoes$, { initialValue: [] });

  protected readonly carregando = signal(true);
  protected readonly excluindo = signal<number | null>(null);
  protected readonly mes = signal(mesAtual());
  protected readonly filtros = signal<FiltrosExtrato>({ ...FILTROS_VAZIOS });

  protected readonly arvore = computed(() => arvoreCategorias(this.categorias(), 'Transacao'));
  protected readonly caixa = computed(() => resumoCaixa(this.transacoes(), this.mes()));
  protected readonly filtradas = computed(() => filtrarExtrato(this.transacoes(), this.mes(), this.filtros()));
  protected readonly grupos = computed(() => agruparPorDia(this.filtradas()));
  protected readonly temFiltro = computed(() => {
    const f = this.filtros();
    return f.tipo !== 'Todos' || !!f.busca.trim() || f.categoriaId !== null || f.cartaoId !== null;
  });
  protected readonly rotuloDia = rotuloDia;

  async ngOnInit(): Promise<void> {
    try {
      await Promise.all([
        this.transacaoService.getTransacoesSnapshot().length ? null : this.transacaoService.carregarTransacoes(),
        this.cartoesService.carregarCartoes(),
        this.categoriaService.getCategoriasSnapshot().length ? null : this.categoriaService.carregarCategorias(),
      ]);
    } finally {
      this.carregando.set(false);
    }
  }

  protected definirTipo(tipo: FiltroTipo): void {
    this.filtros.update((f) => ({ ...f, tipo }));
  }

  protected definirBusca(busca: string): void {
    this.filtros.update((f) => ({ ...f, busca }));
  }

  protected definirCategoria(valor: string): void {
    this.filtros.update((f) => ({ ...f, categoriaId: valor ? Number(valor) : null }));
  }

  protected definirCartao(valor: string): void {
    this.filtros.update((f) => ({ ...f, cartaoId: valor ? Number(valor) : null }));
  }

  protected limparFiltros(): void {
    this.filtros.set({ ...FILTROS_VAZIOS });
  }

  protected excluir(t: Transacao): void {
    if (!t.id || this.excluindo()) return;
    this.alerta.confirmar('Excluir transação', `Excluir "${t.nome}"? Isso não pode ser desfeito.`, async (ok) => {
      if (!ok) return;
      this.excluindo.set(t.id!);
      const sucesso = await this.transacaoService.deletar(t.id!);
      this.excluindo.set(null);
      if (sucesso) this.alerta.sucesso('Pronto', 'Transação excluída.');
      else this.alerta.erro('Erro', 'Não foi possível excluir a transação. Tente novamente.');
    });
  }
}
