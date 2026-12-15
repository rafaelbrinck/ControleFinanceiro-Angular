import { CurrencyPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ProdutosService } from '@app/core/services/produtos.service';
import { NegEstadoComponent } from '@app/features/negocios/components/neg-estado.component';
import { NegPageHeaderComponent } from '@app/features/negocios/components/neg-page-header.component';
import { combinaBusca, faixaPreco } from '@app/features/negocios/utils/negocios-cadastros';
import { Produto } from '@app/shared/models/produto';

/** Catálogo de produtos: busca, filtro por categoria e faixa de preço. */
@Component({
  selector: 'app-produtos',
  standalone: true,
  imports: [CurrencyPipe, RouterLink, NegPageHeaderComponent, NegEstadoComponent],
  templateUrl: './produtos.component.html',
  styleUrl: './produtos.component.css',
})
export class ProdutosComponent implements OnInit {
  private readonly produtoService = inject(ProdutosService);
  private readonly produtos = toSignal(this.produtoService.produtos$, { initialValue: [] as Produto[] });

  protected readonly carregando = signal(true);
  protected readonly busca = signal('');
  protected readonly categoria = signal<number | null>(null);

  /** Só as categorias que têm produto, em ordem alfabética. */
  protected readonly categorias = computed(() => {
    const mapa = new Map<number, string>();
    for (const p of this.produtos()) if (p.categoria && p.cat) mapa.set(p.categoria, p.cat);
    return [...mapa].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  });

  protected readonly filtrados = computed(() =>
    this.produtos().filter(
      (p) =>
        (this.categoria() === null || p.categoria === this.categoria()) &&
        combinaBusca(this.busca(), [p.nome, p.cat, ...p.variacoes.map((v) => v.variacao)]),
    ),
  );

  async ngOnInit(): Promise<void> {
    try {
      if (!this.produtoService.getProdutosSnapshot().length) await this.produtoService.carregarProdutos();
    } finally {
      this.carregando.set(false);
    }
  }

  protected faixa(p: Produto) {
    return faixaPreco(p);
  }
}
