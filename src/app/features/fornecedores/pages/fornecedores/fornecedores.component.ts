import { CurrencyPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AlertaService } from '@app/core/services/alerta.service';
import { FornecedoresService } from '@app/core/services/fornecedores.service';
import { TransacaoService } from '@app/core/services/transacao.service';
import { NegEstadoComponent } from '@app/features/negocios/components/neg-estado.component';
import { NegPageHeaderComponent } from '@app/features/negocios/components/neg-page-header.component';
import { NegSheetComponent } from '@app/features/negocios/components/neg-sheet.component';
import { combinaBusca, gastosPorFornecedor, iniciais, mascaraCpfCnpj, soDigitos } from '@app/features/negocios/utils/negocios-cadastros';
import { Fornecedor } from '@app/shared/models/fornecedor';

interface Rascunho {
  id?: number;
  nome: string;
  cnpj: string;
}

/** Fornecedores: quem você compra e quanto já gastou com cada um (saídas lançadas no Extrato). */
@Component({
  selector: 'app-fornecedores',
  standalone: true,
  imports: [CurrencyPipe, NegPageHeaderComponent, NegEstadoComponent, NegSheetComponent],
  templateUrl: './fornecedores.component.html',
  styleUrls: ['./fornecedores.component.css'],
})
export class FornecedoresComponent implements OnInit {
  private readonly fornecedoresService = inject(FornecedoresService);
  private readonly transacaoService = inject(TransacaoService);
  private readonly alerta = inject(AlertaService);

  private readonly fornecedores = toSignal(this.fornecedoresService.fornecedores$, { initialValue: [] as Fornecedor[] });
  private readonly transacoes = toSignal(this.transacaoService.transacoes$, { initialValue: [] });

  protected readonly carregando = signal(true);
  protected readonly busca = signal('');
  private readonly gastos = computed(() => gastosPorFornecedor(this.transacoes()));

  protected readonly itens = computed(() =>
    this.fornecedores()
      .filter((f) => combinaBusca(this.busca(), [f.nome], [f.cnpj]))
      .map((f) => ({ f, gasto: this.gastos().get(f.id!) ?? { total: 0, compras: 0 } })),
  );

  protected readonly iniciais = iniciais;
  protected readonly documento = mascaraCpfCnpj;

  // Painel
  protected readonly rascunho = signal<Rascunho | null>(null);
  protected readonly tentouSalvar = signal(false);
  protected readonly salvando = signal(false);
  protected readonly erros = computed(() => {
    const r = this.rascunho();
    const e: { nome?: string; cnpj?: string } = {};
    if (!r) return e;
    if (!r.nome.trim()) e.nome = 'Informe o nome do fornecedor.';
    const d = soDigitos(r.cnpj).length;
    if (d && d !== 11 && d !== 14) e.cnpj = 'CNPJ tem 14 dígitos; CPF, 11.';
    return e;
  });

  async ngOnInit(): Promise<void> {
    try {
      await Promise.all([
        this.fornecedoresService.carregarFornecedores(),
        this.transacaoService.getTransacoesSnapshot().length ? null : this.transacaoService.carregarTransacoes(),
      ]);
    } finally {
      this.carregando.set(false);
    }
  }

  protected abrir(f?: Fornecedor): void {
    this.tentouSalvar.set(false);
    this.rascunho.set(f ? { id: f.id, nome: f.nome ?? '', cnpj: mascaraCpfCnpj(f.cnpj) } : { nome: '', cnpj: '' });
  }

  protected fechar(): void {
    if (!this.salvando()) this.rascunho.set(null);
  }

  protected alterar(campo: 'nome' | 'cnpj', e: Event): void {
    const input = e.target as HTMLInputElement;
    const valor = campo === 'cnpj' ? mascaraCpfCnpj(input.value) : input.value;
    if (input.value !== valor) input.value = valor;
    this.rascunho.update((r) => r && { ...r, [campo]: valor });
  }

  protected async salvar(): Promise<void> {
    const r = this.rascunho();
    this.tentouSalvar.set(true);
    if (!r || Object.keys(this.erros()).length || this.salvando()) return;
    this.salvando.set(true);
    const ok = await this.fornecedoresService.salvar({ id: r.id, nome: r.nome.trim(), cnpj: r.cnpj.trim() } as Fornecedor);
    this.salvando.set(false);
    if (!ok) return; // o serviço já mostra o erro
    this.alerta.sucesso('Pronto', r.id ? 'Fornecedor atualizado.' : 'Fornecedor cadastrado.');
    this.rascunho.set(null);
  }

  protected excluir(): void {
    const r = this.rascunho();
    if (!r?.id) return;
    const compras = this.gastos().get(r.id)?.compras ?? 0;
    const aviso = compras ? ` Ele aparece em ${compras} ${compras === 1 ? 'saída' : 'saídas'} do Extrato.` : '';
    this.alerta.confirmar('Excluir fornecedor', `Excluir "${r.nome}"?${aviso}`, async (ok) => {
      if (!ok) return;
      this.salvando.set(true);
      const sucesso = await this.fornecedoresService.deletar(r.id!);
      this.salvando.set(false);
      if (sucesso) {
        this.alerta.sucesso('Pronto', 'Fornecedor excluído.');
        this.rascunho.set(null);
      }
    });
  }
}
