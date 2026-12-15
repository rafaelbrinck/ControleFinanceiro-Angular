import { CurrencyPipe, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { LoginService } from '@app/core/auth/services/login.service';
import { AlertaService } from '@app/core/services/alerta.service';
import { ClientesService } from '@app/core/services/clientes.service';
import { OrcamentoService } from '@app/core/services/orcamento.service';
import { ProdutosService } from '@app/core/services/produtos.service';
import { NegEstadoComponent } from '@app/features/negocios/components/neg-estado.component';
import { NegPageHeaderComponent } from '@app/features/negocios/components/neg-page-header.component';
import { NegSheetComponent } from '@app/features/negocios/components/neg-sheet.component';
import { formatarValorCampo, normalizar, valorDosDigitos } from '@app/features/negocios/utils/negocios-extrato';
import {
  ItemCarrinho,
  TipoDesconto,
  adicionarItem,
  alterarQuantidade,
  calcularTotais,
  totalGanchos,
  totalItens,
} from '@app/features/negocios/utils/negocios-vendas';
import { Cliente } from '@app/shared/models/cliente';
import { Orcamento } from '@app/shared/models/orcamento';
import { Produto, ProdutoOrcamento } from '@app/shared/models/produto';
import { VariacoesDTO } from '@app/shared/models/variacoes';

/** Novo orçamento: escolhe produtos e cliente, ajusta frete/desconto e salva. */
@Component({
  selector: 'app-orcamento',
  standalone: true,
  imports: [CurrencyPipe, NgTemplateOutlet, RouterLink, NegPageHeaderComponent, NegEstadoComponent, NegSheetComponent],
  templateUrl: './orcamento.component.html',
  styleUrl: './orcamento.component.css',
})
export class OrcamentoComponent implements OnInit {
  private readonly loginService = inject(LoginService);
  private readonly produtoService = inject(ProdutosService);
  private readonly clienteService = inject(ClientesService);
  private readonly orcamentoService = inject(OrcamentoService);
  private readonly alerta = inject(AlertaService);
  private readonly router = inject(Router);

  private readonly produtos = toSignal(this.produtoService.produtos$, { initialValue: [] as Produto[] });
  private readonly clientes = toSignal(this.clienteService.clientes$, { initialValue: [] as Cliente[] });
  /** O carrinho fica no serviço: sobrevive à troca de tela e recebe o "Duplicar" da lista. */
  protected readonly itens = toSignal(this.orcamentoService.produtosOrcamento$, { initialValue: [] as ProdutoOrcamento[] });
  protected readonly cliente = toSignal(this.orcamentoService.clienteOrcamento$, { initialValue: new Cliente() });

  protected readonly carregando = signal(true);
  protected readonly salvando = signal(false);
  protected readonly busca = signal('');
  protected readonly aberto = signal<number | null>(null);
  protected readonly painel = signal<'carrinho' | 'cliente' | null>(null);
  protected readonly buscaCliente = signal('');

  protected readonly frete = signal(0);
  protected readonly tipoDesconto = signal<TipoDesconto>('valor');
  protected readonly desconto = signal(0);

  protected readonly produtosFiltrados = computed(() => {
    const termo = normalizar(this.busca());
    const lista = this.produtos();
    return termo ? lista.filter((p) => normalizar(p.nome ?? '').includes(termo)) : lista;
  });

  protected readonly clientesFiltrados = computed(() => {
    const termo = normalizar(this.buscaCliente());
    const lista = this.clientes();
    return termo ? lista.filter((c) => normalizar(c.nome ?? '').includes(termo)) : lista;
  });

  /** Quantidade no carrinho por nome (produto + variação). */
  protected readonly qtdPorNome = computed(() => new Map(this.itens().map((i) => [i.nome ?? '', i.quantidade])));
  protected readonly qtdItens = computed(() => totalItens(this.itens() as ItemCarrinho[]));
  protected readonly ganchos = computed(() => totalGanchos(this.itens()));
  protected readonly totais = computed(() =>
    calcularTotais(this.itens() as ItemCarrinho[], this.frete(), this.tipoDesconto(), this.desconto()),
  );
  protected readonly freteTexto = computed(() => formatarValorCampo(this.frete()));
  protected readonly descontoTexto = computed(() => formatarValorCampo(this.desconto()));

  async ngOnInit(): Promise<void> {
    try {
      await Promise.all([
        this.produtoService.getProdutosSnapshot().length ? null : this.produtoService.carregarProdutos(),
        this.clienteService.getClientesSnapshot().length ? null : this.clienteService.carregarClientes(),
      ]);
    } finally {
      this.carregando.set(false);
    }
  }

  // ---------- Produtos ----------

  protected nomeItem(p: Produto, v?: VariacoesDTO): string {
    return v?.variacao ? `${p.nome} - ${v.variacao}` : (p.nome ?? '');
  }

  protected precoInicial(p: Produto): number {
    return p.variacoes.length ? Math.min(...p.variacoes.map((v) => Number(v.valor) || 0)) : Number(p.valor) || 0;
  }

  protected qtdDoProduto(p: Produto): number {
    const mapa = this.qtdPorNome();
    if (!p.variacoes.length) return mapa.get(p.nome ?? '') ?? 0;
    return p.variacoes.reduce((s, v) => s + (mapa.get(this.nomeItem(p, v)) ?? 0), 0);
  }

  protected alternar(p: Produto): void {
    if (!p.variacoes.length) return;
    this.aberto.update((id) => (id === p.id ? null : (p.id ?? null)));
  }

  protected adicionar(p: Produto, v?: VariacoesDTO): void {
    const item: ItemCarrinho = {
      id: p.id,
      nome: this.nomeItem(p, v),
      valor: Number(v ? v.valor : p.valor) || 0,
      quantidade: 1,
      qtd_gancho: p.qtd_gancho,
    };
    this.salvarItens(adicionarItem(this.itens() as ItemCarrinho[], item));
  }

  protected mudar(nome: string | undefined, delta: number): void {
    this.salvarItens(alterarQuantidade(this.itens() as ItemCarrinho[], nome, delta));
  }

  private salvarItens(itens: ItemCarrinho[]): void {
    this.orcamentoService.addProdutos(itens as ProdutoOrcamento[]);
  }

  // ---------- Cliente ----------

  protected escolherCliente(c: Cliente): void {
    this.orcamentoService.addCliente(c);
    this.buscaCliente.set('');
    this.painel.set(this.itens().length ? 'carrinho' : null);
  }

  // ---------- Frete e desconto ----------

  protected digitarFrete(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.frete.set(valorDosDigitos(input.value));
    input.value = this.freteTexto();
  }

  protected digitarDesconto(e: Event): void {
    const input = e.target as HTMLInputElement;
    const v = valorDosDigitos(input.value);
    this.desconto.set(this.tipoDesconto() === 'porcentagem' ? Math.min(100, v) : v);
    input.value = this.descontoTexto();
  }

  protected trocarDesconto(tipo: TipoDesconto): void {
    this.tipoDesconto.set(tipo);
    this.desconto.set(0);
  }

  // ---------- Salvar ----------

  protected esvaziar(): void {
    this.alerta.confirmar('Esvaziar carrinho', 'Tirar todos os produtos e o cliente deste orçamento?', (ok) => {
      if (!ok) return;
      this.limpar();
      this.painel.set(null);
    });
  }

  private limpar(): void {
    this.orcamentoService.limparOrcamento();
    this.frete.set(0);
    this.desconto.set(0);
    this.tipoDesconto.set('valor');
  }

  protected async salvar(): Promise<void> {
    if (this.salvando()) return;
    if (!this.itens().length) {
      this.alerta.info('Carrinho vazio', 'Adicione pelo menos um produto.');
      return;
    }
    const cliente = this.cliente();
    if (!cliente?.id) {
      this.painel.set('cliente');
      return;
    }
    const t = this.totais();
    const orcamento: Orcamento = {
      cliente,
      produtos: this.itens(),
      valor: t.total,
      valorCredito: t.totalCredito,
      status: 'Aberto',
      idUser: this.loginService.getUserLogado(),
      frete: t.frete,
      desconto: t.desconto,
    };

    this.salvando.set(true);
    const ok = await this.orcamentoService.inserir(orcamento);
    this.salvando.set(false);
    if (!ok) return; // o serviço já avisa o erro

    this.limpar();
    this.painel.set(null);
    if (cliente.telefone) {
      this.alerta.confirmar('Orçamento salvo', `Enviar o resumo para ${cliente.nome} pelo WhatsApp?`, (enviar) => {
        if (enviar) this.orcamentoService.enviarOrcamentoWhatsApp(orcamento);
        void this.router.navigate(['/negocios/orcamentos']);
      });
    } else {
      this.alerta.sucesso('Orçamento salvo', 'Ele já está na lista de orçamentos.');
      void this.router.navigate(['/negocios/orcamentos']);
    }
  }
}
