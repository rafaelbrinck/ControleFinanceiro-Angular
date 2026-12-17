import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { Veiculo } from '@app/shared/models/veiculo';
import { VeiEstadoComponent } from '../../components/vei-estado.component';
import { VeiPageHeaderComponent } from '../../components/vei-page-header.component';
import { VeiSheetComponent } from '../../components/vei-sheet.component';
import { VeiculoFormComponent } from '../../components/veiculo-form/veiculo-form.component';
import { VeiculosService } from '../../services/veiculos.service';
import { iconeTipo, rotuloTipo } from '../../utils/veiculos-cadastro';
import { formatarKm } from '../../utils/veiculos-validacao';

type Painel =
  | { modo: 'novo' }
  | { modo: 'editar'; veiculo: Veiculo }
  | { modo: 'detalhe'; veiculo: Veiculo };

/** Meus veículos: cadastrar, editar, escolher o veículo em uso e excluir. */
@Component({
  selector: 'app-veiculos-meus',
  standalone: true,
  imports: [VeiPageHeaderComponent, VeiEstadoComponent, VeiSheetComponent, VeiculoFormComponent],
  templateUrl: './meus.component.html',
  styleUrl: './meus.component.css',
})
export class VeiculosMeusComponent implements OnInit {
  private readonly servico = inject(VeiculosService);
  private readonly alerta = inject(AlertaService);
  private readonly router = inject(Router);

  readonly veiculos = this.servico.veiculos;
  readonly ativo = this.servico.veiculoAtivo;
  readonly iniciado = signal(false);
  readonly painel = signal<Painel | null>(null);
  readonly excluindo = signal(false);

  readonly icone = iconeTipo;
  readonly tipo = rotuloTipo;
  readonly km = formatarKm;

  readonly tituloPainel = computed(() => {
    const p = this.painel();
    if (!p) return '';
    if (p.modo === 'novo') return 'Novo veículo';
    if (p.modo === 'editar') return 'Editar veículo';
    return p.veiculo.nome;
  });

  async ngOnInit(): Promise<void> {
    await this.servico.carregarVeiculos();
    this.iniciado.set(true);
  }

  /** "Yamaha Lander 250 · ABC1D23 · 2020" (só o que foi preenchido). */
  descricao(v: Veiculo): string {
    const nome = [v.marca, v.modelo].filter(Boolean).join(' ');
    return [nome || this.tipo(v.tipo), v.placa, v.ano].filter(Boolean).join(' · ');
  }

  novo(): void {
    this.painel.set({ modo: 'novo' });
  }

  abrir(v: Veiculo): void {
    this.painel.set({ modo: 'detalhe', veiculo: v });
  }

  editar(v: Veiculo): void {
    this.painel.set({ modo: 'editar', veiculo: v });
  }

  fechar(): void {
    this.painel.set(null);
  }

  usar(v: Veiculo): void {
    this.servico.selecionarVeiculo(v.id);
    this.fechar();
    void this.router.navigate(['/veiculos']);
  }

  aoSalvar(v: Veiculo): void {
    const eraNovo = this.painel()?.modo === 'novo';
    this.fechar();
    // Veículo novo vira o veículo em uso (o serviço já selecionou).
    if (eraNovo) this.servico.selecionarVeiculo(v.id);
  }

  async excluir(v: Veiculo): Promise<void> {
    if (this.excluindo()) return;
    this.excluindo.set(true);
    try {
      const qtd = await this.servico.contarLancamentos(v.id);
      if (!qtd) {
        this.alerta.erro('Erro', 'Não foi possível conferir os lançamentos do veículo. Tente de novo.');
        return;
      }
      const total = qtd.abastecimentos + qtd.manutencoes;
      if (total > 0) {
        this.alerta.info(
          'Veículo com histórico',
          `${v.nome} tem ${total} ${total === 1 ? 'lançamento' : 'lançamentos'} ` +
            `(${qtd.abastecimentos} abastecimentos e ${qtd.manutencoes} manutenções). ` +
            'Para não perder esse histórico, ele não pode ser excluído. Se quiser, mude o nome.',
        );
        return;
      }
      this.alerta.confirmar('Excluir veículo', `Excluir ${v.nome}? Ele não tem nenhum lançamento.`, async (ok) => {
        if (!ok) return;
        const sucesso = await this.servico.deletarVeiculo(v.id);
        if (!sucesso) {
          this.alerta.erro('Erro', 'Não foi possível excluir o veículo. Tente de novo.');
          return;
        }
        this.alerta.sucesso('Excluído', 'Veículo removido.');
        this.fechar();
      });
    } finally {
      this.excluindo.set(false);
    }
  }
}
