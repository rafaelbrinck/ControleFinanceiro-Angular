import { Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { VeiEstadoComponent } from '../../components/vei-estado.component';
import { VeiKpiCardComponent } from '../../components/vei-kpi-card.component';
import { VeiPageHeaderComponent } from '../../components/vei-page-header.component';
import { VeiSeletorMesComponent } from '../../components/vei-seletor-mes.component';
import { VeiSeletorVeiculoComponent } from '../../components/vei-seletor-veiculo.component';
import { VeiculosService } from '../../services/veiculos.service';
import { SEM_CONSUMO, formatarKmL, formatarReais, valorCurto } from '../../utils/veiculos-inicio';
import { HistoricoVeiculo, consumoGeral, evolucaoMensal, relatorioDoMes } from '../../utils/veiculos-relatorio';
import { formatarDataBR } from '../../utils/veiculos-validacao';
import { MesRef, mesAtual, rotuloMes } from '../../utils/vei-mes';

/**
 * Relatórios de Veículos, calculados do histórico completo:
 * consumo por trecho (tanque cheio → tanque cheio), últimos 6 meses e
 * gasto por tipo de serviço.
 */
@Component({
  selector: 'app-veiculos-relatorios',
  standalone: true,
  imports: [RouterLink, VeiPageHeaderComponent, VeiSeletorVeiculoComponent, VeiSeletorMesComponent, VeiKpiCardComponent, VeiEstadoComponent],
  templateUrl: './relatorios.component.html',
  styleUrl: './relatorios.component.css',
})
export class VeiculosRelatoriosComponent implements OnInit {
  private readonly servico = inject(VeiculosService);

  readonly veiculos = this.servico.veiculos;
  readonly ativo = this.servico.veiculoAtivo;

  readonly iniciado = signal(false);
  readonly carregando = signal(false);
  readonly erro = signal(false);
  readonly historico = signal<HistoricoVeiculo | null>(null);
  readonly mesRef = signal<MesRef>(mesAtual());

  readonly reais = formatarReais;
  readonly kmL = formatarKmL;
  readonly curto = valorCurto;
  readonly semConsumo = SEM_CONSUMO;

  readonly nomeMes = computed(() => rotuloMes(this.mesRef()).split(' ')[0].toLowerCase());
  readonly rel = computed(() => {
    const h = this.historico();
    return h ? relatorioDoMes(h, this.mesRef()) : null;
  });
  readonly geral = computed(() => {
    const h = this.historico();
    return h ? consumoGeral(h) : null;
  });
  readonly temLancamentos = computed(() => {
    const h = this.historico();
    return !!h && (h.abastecimentos.length > 0 || h.manutencoes.length > 0);
  });

  /** Trechos do mês, do mais recente para o mais antigo, com largura da barra. */
  readonly trechos = computed(() => {
    const r = this.rel();
    if (!r) return [];
    const lista = [...r.combustivel.trechos].sort((a, b) => b.ate.localeCompare(a.ate));
    const max = Math.max(...lista.map((t) => t.kmPorLitro), 1);
    const melhor = r.combustivel.melhorConsumo;
    const pior = r.combustivel.piorConsumo;
    return lista.map((t) => ({
      ...t,
      largura: Math.max(4, Math.round((t.kmPorLitro / max) * 100)),
      marca: lista.length > 1 && t === melhor ? 'melhor' : lista.length > 1 && t === pior ? 'pior' : null,
    }));
  });

  readonly evolucao = computed(() => {
    const h = this.historico();
    if (!h) return [];
    const meses = evolucaoMensal(h, this.mesRef(), 6);
    const max = Math.max(...meses.map((m) => m.total), 1);
    return meses.map((m) => ({
      ...m,
      altComb: (m.combustivel / max) * 100,
      altMan: (m.manutencao / max) * 100,
    }));
  });

  readonly custoKm = computed(() => {
    const v = this.rel()?.combustivel.custoMedioPorKm;
    return v != null && v > 0 ? formatarReais(v) : null;
  });

  readonly precoMedio = computed(() => {
    const v = this.rel()?.combustivel.mediaPrecoLitro;
    return v ? `${v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}/L` : null;
  });

  constructor() {
    effect(() => {
      this.servico.versaoDados();
      if (untracked(() => this.iniciado())) void untracked(() => this.carregar());
    });
  }

  async ngOnInit(): Promise<void> {
    await this.servico.carregarVeiculos();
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
    this.historico.set(null);
    await this.carregar();
  }

  trocarMes(ref: MesRef): void {
    this.mesRef.set(ref);
  }

  periodo(de: string, ate: string): string {
    return `${formatarDataBR(de).slice(0, 5)} → ${formatarDataBR(ate).slice(0, 5)}`;
  }

  numero(v: number, casas = 1): string {
    return v.toLocaleString('pt-BR', { maximumFractionDigits: casas });
  }
}
