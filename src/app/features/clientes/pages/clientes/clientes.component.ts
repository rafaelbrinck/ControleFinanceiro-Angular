import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { ClientesService } from '@app/core/services/clientes.service';
import { OrcamentoService } from '@app/core/services/orcamento.service';
import { NegEstadoComponent } from '@app/features/negocios/components/neg-estado.component';
import { NegPageHeaderComponent } from '@app/features/negocios/components/neg-page-header.component';
import { NegSheetComponent } from '@app/features/negocios/components/neg-sheet.component';
import {
  combinaBusca,
  historicoCliente,
  iniciais,
  linkInstagram,
  linkWhatsApp,
  mascaraCep,
  mascaraCpfCnpj,
  mascaraTelefone,
} from '@app/features/negocios/utils/negocios-cadastros';
import { STATUS_INFO, StatusOrcamento } from '@app/features/negocios/utils/negocios-vendas';
import { Cliente } from '@app/shared/models/cliente';
import { Orcamento } from '@app/shared/models/orcamento';

/** Clientes: busca, ficha com contato, endereço e histórico de pedidos. */
@Component({
  selector: 'app-clientes',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, RouterLink, NegPageHeaderComponent, NegEstadoComponent, NegSheetComponent],
  templateUrl: './clientes.component.html',
  styleUrl: './clientes.component.css',
})
export class ClientesComponent implements OnInit {
  private readonly clienteService = inject(ClientesService);
  private readonly orcamentoService = inject(OrcamentoService);
  private readonly alerta = inject(AlertaService);
  private readonly router = inject(Router);

  protected readonly clientes = toSignal(this.clienteService.clientes$, { initialValue: [] as Cliente[] });

  protected readonly carregando = signal(true);
  protected readonly busca = signal('');
  protected readonly filtrados = computed(() =>
    this.clientes().filter((c) =>
      combinaBusca(this.busca(), [c.nome, c.cidade, c.bairro, c.instaUser], [c.telefone, c.cpf]),
    ),
  );

  // Ficha
  protected readonly selecionado = signal<Cliente | null>(null);
  protected readonly pedidos = signal<Orcamento[] | null>(null);
  protected readonly historico = computed(() => historicoCliente(this.pedidos() ?? []));
  protected readonly excluindo = signal(false);

  protected readonly iniciais = iniciais;
  protected readonly telefone = mascaraTelefone;
  protected readonly documento = mascaraCpfCnpj;
  protected readonly cep = mascaraCep;
  protected readonly whatsapp = linkWhatsApp;
  protected readonly instagram = linkInstagram;

  async ngOnInit(): Promise<void> {
    try {
      if (!this.clienteService.getClientesSnapshot().length) await this.clienteService.carregarClientes();
    } finally {
      this.carregando.set(false);
    }
  }

  protected local(c: Cliente): string {
    return [c.bairro, c.cidade && c.uf ? `${c.cidade}/${c.uf}` : c.cidade].filter(Boolean).join(' · ');
  }

  protected statusRotulo(o: Orcamento): { rotulo: string; tom: string } {
    return STATUS_INFO[o.status as StatusOrcamento] ?? STATUS_INFO.Aberto;
  }

  protected async abrir(c: Cliente): Promise<void> {
    this.selecionado.set(c);
    this.pedidos.set(null);
    const lista = c.id ? await this.orcamentoService.buscarPorCliente(c.id) : [];
    if (this.selecionado()?.id !== c.id) return; // trocou de cliente no meio
    this.pedidos.set([...(lista ?? [])].sort((a, b) => (b.id ?? 0) - (a.id ?? 0)));
  }

  protected fechar(): void {
    if (!this.excluindo()) this.selecionado.set(null);
  }

  protected novoOrcamento(c: Cliente): void {
    this.orcamentoService.addCliente(c);
    this.selecionado.set(null);
    void this.router.navigate(['/negocios/orcamentos/novo']);
  }

  protected verPedido(o: Orcamento): void {
    this.selecionado.set(null);
    void this.router.navigate(['/negocios/orcamentos', o.id, 'recibo']);
  }

  protected excluir(c: Cliente): void {
    const temPedidos = (this.pedidos()?.length ?? 0) > 0;
    const aviso = temPedidos ? ' Ele tem pedidos registrados, que podem impedir a exclusão.' : '';
    this.alerta.confirmar('Excluir cliente', `Excluir ${c.nome}? Isso não pode ser desfeito.${aviso}`, async (ok) => {
      if (!ok) return;
      this.excluindo.set(true);
      const sucesso = await this.clienteService.deletar(c.id);
      this.excluindo.set(false);
      if (sucesso) {
        this.selecionado.set(null);
        this.alerta.sucesso('Pronto', 'Cliente excluído.');
      } else {
        this.alerta.erro('Não foi possível excluir', 'Clientes com orçamentos registrados não podem ser apagados.');
      }
    });
  }
}
