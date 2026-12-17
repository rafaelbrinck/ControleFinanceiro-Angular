import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EventoTimeline } from '@app/shared/models/veiculo';
import {
  PainelLancamento,
  VeiPainelLancamentoComponent,
  tituloLancamento,
} from '../../components/vei-painel-lancamento.component';
import { VeiEstadoComponent } from '../../components/vei-estado.component';
import { VeiKpiCardComponent } from '../../components/vei-kpi-card.component';
import { VeiPageHeaderComponent } from '../../components/vei-page-header.component';
import { VeiSeletorMesComponent } from '../../components/vei-seletor-mes.component';
import { VeiSeletorVeiculoComponent } from '../../components/vei-seletor-veiculo.component';
import { VeiculosService } from '../../services/veiculos.service';
import { SEM_CONSUMO, fatiasGasto, formatarKmL, formatarReais, linhaLancamento, mesDoServico } from '../../utils/veiculos-inicio';
import { formatarKm, hojeISO } from '../../utils/veiculos-validacao';
import { MesRef, mesAtual, rotuloMes } from '../../utils/vei-mes';

/**
 * Início de Veículos: resumo do mês, consumo e lançamentos.
 * Tocar num lançamento abre os detalhes (editar/excluir); "Registrar" abre
 * a escolha entre abastecimento e manutenção.
 */
@Component({
  selector: 'app-veiculos-inicio',
  standalone: true,
  imports: [
    RouterLink,
    VeiPageHeaderComponent,
    VeiSeletorMesComponent,
    VeiSeletorVeiculoComponent,
    VeiKpiCardComponent,
    VeiEstadoComponent,
    VeiPainelLancamentoComponent,
  ],
  templateUrl: './inicio.component.html',
  styleUrl: './inicio.component.css',
})
export class VeiculosInicioComponent implements OnInit {
  private readonly servico = inject(VeiculosService);

  readonly veiculos = this.servico.veiculos;
  readonly ativo = this.servico.veiculoAtivo;
  readonly lancamentos = this.servico.timeline;
  readonly temMais = this.servico.timelineTemMais;
  readonly resumo = this.servico.resumoMes;
  readonly relatorio = this.servico.relatorio;
  readonly carregandoMes = this.servico.carregando;

  readonly iniciado = signal(false);
  readonly mesRef = signal<MesRef>(mesAtual());
  readonly painel = signal<PainelLancamento | null>(null);
  readonly hoje = hojeISO();

  readonly reais = formatarReais;
  readonly kmTexto = formatarKm;
  readonly tituloDe = tituloLancamento;

  readonly rotuloDoMes = computed(() => rotuloMes(this.mesRef()).split(' ')[0]);
  readonly fatias = computed(() => fatiasGasto(this.resumo()));
  readonly consumo = computed(() => formatarKmL(this.relatorio()?.combustivel.consumoMedioKmL));
  readonly custoKm = computed(() => {
    const v = this.relatorio()?.combustivel.custoMedioPorKm;
    return v != null && v > 0 ? formatarReais(v) : null;
  });
  readonly detalheConsumo = computed(() => {
    const c = this.relatorio()?.combustivel;
    if (!c || c.consumoMedioKmL == null) return SEM_CONSUMO;
    return `${c.kmPercorridosEstimados.toLocaleString('pt-BR')} km medidos`;
  });

  async ngOnInit(): Promise<void> {
    await Promise.all([this.servico.carregarVeiculos(), this.servico.carregarTiposServico()]);
    this.iniciado.set(true);
    await this.carregarMes();
  }

  async trocarVeiculo(id: number): Promise<void> {
    if (this.ativo()?.id === id) return;
    this.servico.selecionarVeiculo(id);
    await this.carregarMes(true);
  }

  async trocarMes(ref: MesRef): Promise<void> {
    this.mesRef.set(ref);
    await this.carregarMes(true);
  }

  async carregarMes(forcar = false): Promise<void> {
    const v = this.ativo();
    if (!v) return;
    const { mes, ano } = mesDoServico(this.mesRef());
    await Promise.all([
      this.servico.carregarTimelineEResumo(v.id, mes, ano, forcar),
      this.servico.carregarRelatorio(v.id, mes, ano, forcar),
    ]);
  }

  verMais(): void {
    this.servico.carregarMaisTimeline();
  }

  registrar(): void {
    this.painel.set({ modo: 'registrar' });
  }

  abrir(e: EventoTimeline): void {
    this.painel.set({ modo: 'detalhe', evento: e });
  }

  /** Depois de salvar/excluir: atualiza consumo/relatório (a lista já se atualizou). */
  aoSalvar(): void {
    const v = this.ativo();
    if (!v) return;
    const { mes, ano } = mesDoServico(this.mesRef());
    void this.servico.carregarRelatorio(v.id, mes, ano, true);
  }

  linha(e: EventoTimeline): string {
    return linhaLancamento(e, this.hoje);
  }

  precoLitro(v: number): string {
    return `${v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 3 })}/L`;
  }
}
