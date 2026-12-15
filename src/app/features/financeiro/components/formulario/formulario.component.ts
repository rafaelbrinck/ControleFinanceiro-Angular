import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { CartoesService } from '@app/core/services/cartao.service';
import { CategoriaService } from '@app/core/services/categoria.service';
import { FornecedoresService } from '@app/core/services/fornecedores.service';
import { TransacaoService } from '@app/core/services/transacao.service';
import { NegEstadoComponent } from '@app/features/negocios/components/neg-estado.component';
import { NegPageHeaderComponent } from '@app/features/negocios/components/neg-page-header.component';
import {
  arvoreCategorias,
  chaveDia,
  formatarValorCampo,
  paraInputData,
  valorDosDigitos,
} from '@app/features/negocios/utils/negocios-extrato';
import { Cartao } from '@app/shared/models/cartao';
import { Categoria } from '@app/shared/models/categoria';
import { Fornecedor } from '@app/shared/models/fornecedor';
import { Transacao } from '@app/shared/models/transacao';

type Tipo = 'Entrada' | 'Saida';
type Campo = 'tipo' | 'valor' | 'nome' | 'data';

/** Nova transação / editar transação do Negócios. */
@Component({
  selector: 'app-formulario',
  standalone: true,
  imports: [RouterLink, NegPageHeaderComponent, NegEstadoComponent],
  templateUrl: './formulario.component.html',
  styleUrl: './formulario.component.css',
})
export class FormularioComponent implements OnInit {
  private readonly transacaoService = inject(TransacaoService);
  private readonly categoriaService = inject(CategoriaService);
  private readonly cartoesService = inject(CartoesService);
  private readonly fornecedoresService = inject(FornecedoresService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly alerta = inject(AlertaService);

  protected readonly id = signal<number | null>(null);
  protected readonly carregando = signal(true);
  protected readonly naoEncontrada = signal(false);
  protected readonly salvando = signal(false);
  protected readonly excluindo = signal(false);
  protected readonly tentouSalvar = signal(false);

  protected readonly tipo = signal<Tipo | null>(null);
  protected readonly valor = signal(0);
  protected readonly valorTexto = computed(() => formatarValorCampo(this.valor()));
  protected readonly nome = signal('');
  protected readonly data = signal(chaveDia(new Date()));
  protected readonly categoriaId = signal<number | null>(null);
  protected readonly fornecedorId = signal<number | null>(null);
  protected readonly cartaoId = signal<number | null>(null);

  private readonly categorias = signal<Categoria[]>([]);
  protected readonly arvore = computed(() => arvoreCategorias(this.categorias()));
  protected readonly cartoes = signal<Cartao[]>([]);
  protected readonly fornecedores = signal<Fornecedor[]>([]);

  protected readonly hoje = chaveDia(new Date());
  protected readonly ontem = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return chaveDia(d);
  })();

  protected readonly erros = computed(() => {
    const e: Partial<Record<Campo, string>> = {};
    if (!this.tipo()) e.tipo = 'Escolha se é entrada ou saída.';
    if (!(this.valor() > 0)) e.valor = 'Informe um valor maior que zero.';
    if (!this.nome().trim()) e.nome = 'Descreva a transação.';
    if (!this.data()) e.data = 'Informe a data.';
    return e;
  });

  async ngOnInit(): Promise<void> {
    const id = Number(this.route.snapshot.params['id']);
    if (id) this.id.set(id);

    try {
      const [cats] = await Promise.all([
        this.categoriaService.listar('Transacao'),
        this.cartoesService.carregarCartoes(),
        this.fornecedoresService.carregarFornecedores(),
      ]);
      this.categorias.set(cats);
      this.cartoes.set(this.cartoesService.getCartoesSnapshot());
      this.fornecedores.set(this.fornecedoresService.getFornecedoresSnapshot());

      if (id) {
        const t = await this.transacaoService.buscarId(id);
        if (!t.id) {
          this.naoEncontrada.set(true);
          return;
        }
        this.tipo.set(t.tipo === 'Entrada' || t.tipo === 'Saida' ? t.tipo : null);
        this.valor.set(Number(t.valor) || 0);
        this.nome.set(t.nome ?? '');
        this.data.set(paraInputData(t.data) || this.hoje);
        this.categoriaId.set(t.categoria ?? null);
        this.fornecedorId.set(t.fornecedor_id ?? null);
        this.cartaoId.set(t.cartao_id ?? null);
      }
    } finally {
      this.carregando.set(false);
    }
  }

  protected digitarValor(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    this.valor.set(valorDosDigitos(input.value));
    input.value = this.valorTexto();
  }

  protected numero(valor: string): number | null {
    return valor ? Number(valor) : null;
  }

  protected erro(campo: Campo): string | null {
    return this.tentouSalvar() ? (this.erros()[campo] ?? null) : null;
  }

  protected async salvar(): Promise<void> {
    this.tentouSalvar.set(true);
    if (Object.keys(this.erros()).length > 0 || this.salvando()) return;

    const saida = this.tipo() === 'Saida';
    const t: Transacao = {
      nome: this.nome().trim(),
      valor: this.valor(),
      tipo: this.tipo()!,
      categoria: this.categoriaId(),
      data: this.data(),
      // Cartão e fornecedor só fazem sentido em saídas.
      cartao_id: saida ? this.cartaoId() : null,
      fornecedor_id: saida ? this.fornecedorId() : null,
    };

    this.salvando.set(true);
    const id = this.id();
    const ok = id ? await this.transacaoService.editar(id, t) : await this.transacaoService.inserir(t);
    this.salvando.set(false);

    if (!ok) {
      this.alerta.erro('Erro', 'Não foi possível salvar a transação. Tente novamente.');
      return;
    }
    this.alerta.sucesso('Pronto', id ? 'Transação atualizada.' : 'Transação lançada.');
    void this.router.navigate(['/negocios/extrato']);
  }

  protected excluir(): void {
    const id = this.id();
    if (!id || this.excluindo()) return;
    this.alerta.confirmar('Excluir transação', `Excluir "${this.nome() || 'esta transação'}"? Isso não pode ser desfeito.`, async (ok) => {
      if (!ok) return;
      this.excluindo.set(true);
      const sucesso = await this.transacaoService.deletar(id);
      this.excluindo.set(false);
      if (!sucesso) {
        this.alerta.erro('Erro', 'Não foi possível excluir a transação. Tente novamente.');
        return;
      }
      this.alerta.sucesso('Pronto', 'Transação excluída.');
      void this.router.navigate(['/negocios/extrato']);
    });
  }
}
