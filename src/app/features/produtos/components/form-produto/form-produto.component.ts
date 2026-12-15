import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { CategoriaService } from '@app/core/services/categoria.service';
import { ProdutosService } from '@app/core/services/produtos.service';
import { NegEstadoComponent } from '@app/features/negocios/components/neg-estado.component';
import { NegPageHeaderComponent } from '@app/features/negocios/components/neg-page-header.component';
import { errosProduto } from '@app/features/negocios/utils/negocios-cadastros';
import { arvoreCategorias, formatarValorCampo, valorDosDigitos } from '@app/features/negocios/utils/negocios-extrato';
import { Categoria } from '@app/shared/models/categoria';
import { Produto } from '@app/shared/models/produto';

interface LinhaOpcao {
  chave: number;
  id?: number;
  variacao: string;
  valor: number;
}

/** Cadastro e edição de produto: preço único ou opções (tamanho, cor…) com preços próprios. */
@Component({
  selector: 'app-form-produto',
  standalone: true,
  imports: [RouterLink, NegPageHeaderComponent, NegEstadoComponent],
  templateUrl: './form-produto.component.html',
  styleUrl: './form-produto.component.css',
})
export class FormProdutoComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly produtoService = inject(ProdutosService);
  private readonly categoriaService = inject(CategoriaService);
  private readonly alerta = inject(AlertaService);

  private readonly todasCategorias = toSignal(this.categoriaService.categorias$, { initialValue: [] as Categoria[] });
  protected readonly categorias = computed(() => arvoreCategorias(this.todasCategorias(), 'Produto'));

  protected readonly id = signal<number | null>(null);
  protected readonly carregando = signal(true);
  protected readonly naoEncontrado = signal(false);
  protected readonly salvando = signal(false);
  protected readonly excluindo = signal(false);
  protected readonly tentouSalvar = signal(false);

  protected readonly nome = signal('');
  protected readonly categoria = signal<number | null>(null);
  protected readonly ganchos = signal<number | null>(null);
  protected readonly comVariacoes = signal(false);
  protected readonly valor = signal(0);
  protected readonly opcoes = signal<LinhaOpcao[]>([]);
  private proximaChave = 1;

  protected readonly erros = computed(() =>
    errosProduto({
      nome: this.nome(),
      categoria: this.categoria(),
      comVariacoes: this.comVariacoes(),
      valor: this.valor(),
      variacoes: this.opcoes(),
    }),
  );
  protected readonly valorTexto = computed(() => formatarValorCampo(this.valor()));
  protected readonly formatar = formatarValorCampo;

  async ngOnInit(): Promise<void> {
    const id = Number(this.route.snapshot.paramMap.get('id')) || null;
    this.id.set(id);
    try {
      await this.categoriaService.carregarCategorias();
      if (!id) return;
      const local = this.produtoService.getProdutosSnapshot().find((p) => p.id === id);
      const p = local ?? (await this.produtoService.buscarId(id));
      if (!p) {
        this.naoEncontrado.set(true);
        return;
      }
      this.nome.set(p.nome ?? '');
      this.categoria.set(p.categoria ?? null);
      this.ganchos.set(p.qtd_gancho ?? null);
      this.valor.set(Number(p.valor) || 0);
      const vs = p.variacoes ?? [];
      this.comVariacoes.set(vs.length > 0);
      this.opcoes.set(vs.map((v) => ({ chave: this.proximaChave++, id: v.id, variacao: v.variacao ?? '', valor: Number(v.valor) || 0 })));
    } finally {
      this.carregando.set(false);
    }
  }

  protected escolherCategoria(valor: string): void {
    this.categoria.set(valor ? Number(valor) : null);
  }

  protected digitarValor(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.valor.set(valorDosDigitos(input.value));
    input.value = this.valorTexto();
  }

  protected modo(comVariacoes: boolean): void {
    if (comVariacoes === this.comVariacoes()) return;
    if (comVariacoes) {
      this.comVariacoes.set(true);
      if (!this.opcoes().length) this.adicionarOpcao(this.valor());
      return;
    }
    const temOpcoes = this.opcoes().some((o) => o.variacao.trim() || o.valor > 0);
    if (!temOpcoes) {
      this.comVariacoes.set(false);
      this.opcoes.set([]);
      return;
    }
    this.alerta.confirmar('Usar preço único?', 'As opções deste produto serão removidas ao salvar.', (ok) => {
      if (!ok) return;
      this.comVariacoes.set(false);
      this.opcoes.set([]);
    });
  }

  protected adicionarOpcao(valor = 0): void {
    this.opcoes.update((l) => [...l, { chave: this.proximaChave++, variacao: '', valor }]);
    setTimeout(() => document.querySelectorAll<HTMLInputElement>('.opcao-nome').item(this.opcoes().length - 1)?.focus());
  }

  protected alterarOpcao(chave: number, campo: 'variacao' | 'valor', e: Event): void {
    const input = e.target as HTMLInputElement;
    if (campo === 'valor') {
      const v = valorDosDigitos(input.value);
      input.value = formatarValorCampo(v);
      this.opcoes.update((l) => l.map((o) => (o.chave === chave ? { ...o, valor: v } : o)));
    } else {
      this.opcoes.update((l) => l.map((o) => (o.chave === chave ? { ...o, variacao: input.value } : o)));
    }
  }

  /** Só some da tela; o banco só muda quando você salvar. */
  protected removerOpcao(chave: number): void {
    this.opcoes.update((l) => l.filter((o) => o.chave !== chave));
  }

  protected async salvar(): Promise<void> {
    this.tentouSalvar.set(true);
    if (Object.keys(this.erros()).length || this.salvando()) {
      setTimeout(() => document.querySelector<HTMLElement>('.is-invalid, .erro-opcoes')?.scrollIntoView({ block: 'center' }));
      return;
    }
    const produto = {
      nome: this.nome().trim(),
      categoria: this.categoria()!,
      qtd_gancho: this.ganchos() ?? undefined,
      valor: this.comVariacoes() ? 0 : this.valor(),
      variacoes: this.comVariacoes()
        ? this.opcoes().map((o) => ({ id: o.id, variacao: o.variacao.trim().toUpperCase(), valor: o.valor }))
        : [],
    } as Produto;

    this.salvando.set(true);
    const id = this.id();
    const ok = id ? await this.produtoService.editar(id, produto) : await this.produtoService.inserir(produto);
    this.salvando.set(false);
    if (!ok) return; // o serviço já explica o erro
    this.alerta.sucesso('Pronto', id ? 'Produto atualizado.' : 'Produto cadastrado.');
    void this.router.navigate(['/negocios/produtos']);
  }

  protected excluir(): void {
    const id = this.id();
    if (!id || this.excluindo()) return;
    this.alerta.confirmar('Excluir produto', `Excluir "${this.nome()}"? Orçamentos antigos continuam mostrando o produto.`, async (ok) => {
      if (!ok) return;
      this.excluindo.set(true);
      const sucesso = await this.produtoService.deletar(id);
      this.excluindo.set(false);
      if (!sucesso) {
        this.alerta.erro('Não foi possível excluir', 'Tente remover as opções do produto, salvar e excluir de novo.');
        return;
      }
      this.alerta.sucesso('Pronto', 'Produto excluído.');
      void this.router.navigate(['/negocios/produtos']);
    });
  }
}
