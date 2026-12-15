import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { PesoRegistro } from '@app/shared/models/dieta';
import { DietaEmptyStateComponent } from '../../components/empty-state/dieta-empty-state.component';
import { DietaPageHeaderComponent } from '../../components/page-header/dieta-page-header.component';
import { DietaPesoFormComponent } from '../../components/peso/peso-form/dieta-peso-form.component';
import { DietaPesoGraficoComponent } from '../../components/peso/peso-grafico/dieta-peso-grafico.component';
import { DietaPesoHistoricoComponent } from '../../components/peso/peso-historico/dieta-peso-historico.component';
import { DietaSecaoEstadoComponent } from '../../components/secao-estado/dieta-secao-estado.component';
import { DietaSheetComponent } from '../../components/sheet/dieta-sheet.component';
import { DietaStatCardComponent } from '../../components/stat-card/dieta-stat-card.component';
import { DietaPesoService } from '../../services/dieta-peso.service';
import { dataEfetiva, formatarDataRelativa, formatarPeso } from '../../utils/dieta-datas';

type PainelPeso = { modo: 'novo' } | { modo: 'editar'; registro: PesoRegistro };

const fmtDataLonga = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });

/** Meu Peso — cadastro, edição, exclusão, histórico e gráfico de evolução. */
@Component({
  selector: 'app-dieta-peso',
  standalone: true,
  imports: [
    DietaPageHeaderComponent,
    DietaStatCardComponent,
    DietaEmptyStateComponent,
    DietaSecaoEstadoComponent,
    DietaSheetComponent,
    DietaPesoFormComponent,
    DietaPesoGraficoComponent,
    DietaPesoHistoricoComponent,
  ],
  templateUrl: './dieta-peso.component.html',
})
export class DietaPesoComponent implements OnInit {
  private readonly pesoService = inject(DietaPesoService);
  private readonly alertaService = inject(AlertaService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly historico = this.pesoService.historico.estado;

  readonly painel = signal<PainelPeso | null>(null);
  readonly excluindoId = signal<number | null>(null);

  readonly registros = computed(() => this.historico().dados ?? []);

  readonly atual = computed<PesoRegistro | null>(() => this.registros()[0] ?? null);
  readonly primeiro = computed<PesoRegistro | null>(() => this.registros().at(-1) ?? null);

  readonly cardAtual = computed(() => {
    const a = this.atual();
    return a
      ? { valor: `${formatarPeso(a.peso)} kg`, detalhe: formatarDataRelativa(dataEfetiva(a)) }
      : { valor: null, detalhe: 'Nenhuma pesagem' };
  });

  readonly cardVariacao = computed(() => {
    const a = this.atual();
    const p = this.primeiro();
    if (!a || !p || a.id === p.id) return { valor: null, detalhe: 'Precisa de 2 pesagens' };
    const d = Math.round((a.peso - p.peso) * 100) / 100;
    return {
      valor: d === 0 ? '0 kg' : `${d > 0 ? '+' : '−'}${formatarPeso(Math.abs(d))} kg`,
      detalhe: `Desde ${fmtDataLonga.format(dataEfetiva(p))}`,
    };
  });

  readonly totalPesagens = computed(() => {
    const n = this.registros().length;
    return n ? String(n) : null;
  });

  ngOnInit(): void {
    void this.pesoService.historico.carregar();

    // Atalho do dashboard: /dieta/peso?acao=registrar abre o formulário.
    if (this.route.snapshot.queryParamMap.get('acao') === 'registrar') {
      this.painel.set({ modo: 'novo' });
      void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }
  }

  recarregar(): void {
    void this.pesoService.historico.carregar(true);
  }

  abrirNovo(): void {
    this.painel.set({ modo: 'novo' });
  }

  abrirEdicao(registro: PesoRegistro): void {
    this.painel.set({ modo: 'editar', registro });
  }

  fecharPainel(): void {
    this.painel.set(null);
  }

  registroEmEdicao(): PesoRegistro | null {
    const p = this.painel();
    return p?.modo === 'editar' ? p.registro : null;
  }

  confirmarExclusao(registro: PesoRegistro): void {
    const quando = fmtDataLonga.format(dataEfetiva(registro));
    this.alertaService.confirmar(
      'Excluir pesagem',
      `Excluir a pesagem de ${formatarPeso(registro.peso)} kg de ${quando}? Esta ação não pode ser desfeita.`,
      (confirmado) => {
        if (confirmado) void this.excluir(registro);
      },
    );
  }

  private async excluir(registro: PesoRegistro): Promise<void> {
    this.excluindoId.set(registro.id);
    try {
      const res = await this.pesoService.excluir(registro.id);
      if (res.ok) {
        this.alertaService.sucesso('Pesagem excluída', 'O registro foi removido do seu histórico.');
      } else {
        this.alertaService.erro('Não foi possível excluir', res.erro);
      }
    } finally {
      this.excluindoId.set(null);
    }
  }
}
