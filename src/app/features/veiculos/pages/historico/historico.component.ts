import { Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EventoTimeline } from '@app/shared/models/veiculo';
import {
  PainelLancamento,
  VeiPainelLancamentoComponent,
  tituloLancamento,
} from '../../components/vei-painel-lancamento.component';
import { VeiEstadoComponent } from '../../components/vei-estado.component';
import { VeiPageHeaderComponent } from '../../components/vei-page-header.component';
import { VeiSeletorVeiculoComponent } from '../../components/vei-seletor-veiculo.component';
import { VeiculosService } from '../../services/veiculos.service';
import { formatarReais, linhaLancamento } from '../../utils/veiculos-inicio';
import {
  FiltroHistorico,
  HistoricoVeiculo,
  agruparPorMes,
  eventosDoHistorico,
} from '../../utils/veiculos-relatorio';
import { hojeISO } from '../../utils/veiculos-validacao';

const POR_PAGINA = 40;

/** Histórico completo do veículo, agrupado por mês, com filtro por tipo. */
@Component({
  selector: 'app-veiculos-historico',
  standalone: true,
  imports: [RouterLink, VeiPageHeaderComponent, VeiSeletorVeiculoComponent, VeiEstadoComponent, VeiPainelLancamentoComponent],
  templateUrl: './historico.component.html',
  styleUrl: './historico.component.css',
})
export class VeiculosHistoricoComponent implements OnInit {
  private readonly servico = inject(VeiculosService);

  readonly veiculos = this.servico.veiculos;
  readonly ativo = this.servico.veiculoAtivo;

  readonly iniciado = signal(false);
  readonly carregando = signal(false);
  readonly erro = signal(false);
  readonly historico = signal<HistoricoVeiculo | null>(null);
  readonly filtro = signal<FiltroHistorico>('todos');
  readonly visiveis = signal(POR_PAGINA);
  readonly painel = signal<PainelLancamento | null>(null);
  readonly hoje = hojeISO();

  readonly reais = formatarReais;
  readonly tituloDe = tituloLancamento;

  readonly filtros: ReadonlyArray<{ valor: FiltroHistorico; rotulo: string }> = [
    { valor: 'todos', rotulo: 'Todos' },
    { valor: 'abastecimento', rotulo: 'Abastecimentos' },
    { valor: 'manutencao', rotulo: 'Manutenções' },
  ];

  readonly eventos = computed(() => {
    const h = this.historico();
    return h ? eventosDoHistorico(h, this.filtro()) : [];
  });
  readonly total = computed(() => this.eventos().reduce((s, e) => s + e.valor_total, 0));
  readonly grupos = computed(() => agruparPorMes(this.eventos().slice(0, this.visiveis())));
  readonly temMais = computed(() => this.eventos().length > this.visiveis());

  constructor() {
    // Algo foi salvo/editado/excluído (aqui ou no Início): recarrega.
    effect(() => {
      this.servico.versaoDados();
      if (untracked(() => this.iniciado())) void untracked(() => this.carregar());
    });
  }

  async ngOnInit(): Promise<void> {
    await this.servico.carregarVeiculos();
    await this.servico.carregarTiposServico();
    await this.carregar();
    this.iniciado.set(true);
  }

  async carregar(): Promise<void> {
    const v = this.ativo();
    if (!v) {
      this.historico.set(null);
      return;
    }
    this.carregando.set(true);
    this.erro.set(false);
    const dados = await this.servico.carregarHistoricoCompleto(v.id);
    if (this.ativo()?.id !== v.id) return;
    this.carregando.set(false);
    this.erro.set(!dados);
    this.historico.set(dados);
  }

  async trocarVeiculo(id: number): Promise<void> {
    if (this.ativo()?.id === id) return;
    this.servico.selecionarVeiculo(id);
    this.visiveis.set(POR_PAGINA);
    this.historico.set(null);
    await this.carregar();
  }

  escolherFiltro(f: FiltroHistorico): void {
    this.filtro.set(f);
    this.visiveis.set(POR_PAGINA);
  }

  verMais(): void {
    this.visiveis.update((n) => n + POR_PAGINA);
  }

  registrar(): void {
    this.painel.set({ modo: 'registrar' });
  }

  abrir(e: EventoTimeline): void {
    this.painel.set({ modo: 'detalhe', evento: e });
  }

  linha(e: EventoTimeline): string {
    return linhaLancamento(e, this.hoje);
  }
}
