import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ContaDetalhada } from '@app/shared/models/conta';
import { CasaEstadoComponent } from '../../components/casa-estado.component';
import { CasaKpiCardComponent } from '../../components/casa-kpi-card.component';
import { CasaPageHeaderComponent } from '../../components/casa-page-header.component';
import { CasaSeletorMesComponent } from '../../components/casa-seletor-mes.component';
import { BillsService } from '../../services/bills.service';
import { FamilyService } from '../../services/family.service';
import { CompraRegistrada, NotasFiscaisService } from '../../services/notas-fiscais.service';
import { diaMes, nomeDoMembro } from '../../utils/casa-contas';
import { MesRef, formatarReais, mesAtual, mesmoMes, rotuloMes } from '../../utils/casa-mes';
import { acertoDeContas, contasDoMes, evolucaoMensal, gastosPorCategoria, prefixoMes, ultimosMeses, variacao } from '../../utils/casa-relatorio';

/** Relatórios da Casa: acerto de contas, categorias, últimos 6 meses e maiores contas. */
@Component({
  selector: 'app-relatorios-contas-casa',
  standalone: true,
  imports: [RouterLink, CasaPageHeaderComponent, CasaSeletorMesComponent, CasaKpiCardComponent, CasaEstadoComponent],
  templateUrl: './relatorios.component.html',
  styleUrl: './relatorios.component.scss',
})
export class RelatoriosComponent implements OnInit {
  private readonly familyService = inject(FamilyService);
  private readonly bills = inject(BillsService);
  private readonly notasService = inject(NotasFiscaisService);

  protected readonly familia = this.familyService.familiaAtual;
  protected readonly membros = this.familyService.membros;
  protected readonly carregandoFamilia = this.familyService.carregando;

  protected readonly mesRef = signal<MesRef>(mesAtual());
  protected readonly historico = signal<ContaDetalhada[]>([]);
  protected readonly meses = signal<MesRef[]>([]);
  protected readonly notas = signal<CompraRegistrada[] | null>(null);
  protected readonly carregando = signal(false);
  protected readonly erro = signal(false);
  protected readonly familiaVerificada = signal(false);
  private pedido = 0;

  protected readonly reais = formatarReais;
  protected readonly dia = diaMes;

  protected readonly contas = computed(() => contasDoMes(this.historico(), this.mesRef()));
  protected readonly total = computed(() => this.contas().reduce((s, c) => s + (Number(c.valor) || 0), 0));
  protected readonly acerto = computed(() =>
    acertoDeContas(this.contas(), this.membros().map((m) => ({ id: m.id, nome: nomeDoMembro(m) }))),
  );
  protected readonly parteDeCada = computed(() => (this.membros().length ? this.acerto().totalPago / this.membros().length : 0));
  protected readonly categorias = computed(() => gastosPorCategoria(this.contas()));
  protected readonly evolucao = computed(() => evolucaoMensal(this.historico(), this.meses()));
  protected readonly comparacao = computed(() => {
    const ev = this.evolucao();
    if (ev.length < 2) return null;
    return variacao(ev[ev.length - 1].total, ev[ev.length - 2].total);
  });
  protected readonly maiores = computed(() => [...this.contas()].sort((a, b) => (Number(b.valor) || 0) - (Number(a.valor) || 0)).slice(0, 5));

  /** Mercado do mês pelas notas lidas (fora das contas). null = notas indisponíveis. */
  protected readonly mercado = computed(() => {
    const notas = this.notas();
    if (!notas) return null;
    const p = prefixoMes(this.mesRef());
    const doMes = notas.filter((n) => String(n.emitida_em).startsWith(p));
    return { qtd: doMes.length, total: doMes.reduce((s, n) => s + Number(n.valor_pago ?? n.total ?? 0), 0) };
  });

  protected readonly nomeMes = computed(() => rotuloMes(this.mesRef()).split(' ')[0].toLowerCase());

  async ngOnInit(): Promise<void> {
    await this.familyService.carregarFamiliaDoUsuario();
    this.familiaVerificada.set(true);
    if (!this.familia()) return;
    void this.carregarNotas();
    await this.carregar();
  }

  protected async trocarMes(ref: MesRef): Promise<void> {
    if (mesmoMes(ref, this.mesRef())) return;
    this.mesRef.set(ref);
    await this.carregar();
  }

  protected async carregar(): Promise<void> {
    const familia = this.familia();
    if (!familia) return;
    const meu = ++this.pedido;
    const intervalo = ultimosMeses(this.mesRef(), 6);
    this.carregando.set(true);
    this.erro.set(false);
    try {
      const contas = await this.bills.buscarPorPeriodo(familia.id, intervalo.inicio, intervalo.fim);
      if (meu !== this.pedido) return;
      this.meses.set(intervalo.meses);
      this.historico.set(contas);
    } catch {
      if (meu === this.pedido) this.erro.set(true);
    } finally {
      if (meu === this.pedido) this.carregando.set(false);
    }
  }

  private async carregarNotas(): Promise<void> {
    const r = await this.notasService.listar();
    this.notas.set(r.ok ? r.notas : null);
  }

  /** Valor curto para cima das barras: "850", "1,2 mil". */
  protected curto(v: number): string {
    if (!v) return '–';
    if (v >= 1000) return `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
    return String(Math.round(v));
  }

  protected iniciais(nome: string): string {
    return nome.trim().charAt(0).toUpperCase() || '?';
  }

  protected corDoSaldo(saldo: number): string {
    if (Math.abs(saldo) < 0.005) return 'text-muted';
    return saldo > 0 ? 'text-success' : 'text-danger';
  }

  protected textoDoSaldo(saldo: number): string {
    if (Math.abs(saldo) < 0.005) return 'em dia';
    return saldo > 0 ? `recebe ${this.reais(saldo)}` : `deve ${this.reais(-saldo)}`;
  }
}
