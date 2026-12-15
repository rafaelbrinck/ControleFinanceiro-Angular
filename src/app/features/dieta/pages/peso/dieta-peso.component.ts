import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { PesoRegistro } from '@app/shared/models/dieta';
import { DietaMedidasPainelComponent } from '../../components/medidas/medidas-painel/dieta-medidas-painel.component';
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

/** Meu Peso — pesagens (cadastro, histórico, gráfico) e, na outra aba, medidas corporais. */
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
    DietaMedidasPainelComponent,
  ],
  templateUrl: './dieta-peso.component.html',
  styles: `
    .abas { display: grid; grid-template-columns: 1fr 1fr; gap: 0.25rem; padding: 0.25rem; background: #f1f5f9; border-radius: 999px; max-width: 360px; }
    .aba { border: 0; background: transparent; border-radius: 999px; min-height: 44px; font-weight: 700; color: #475569; }
    .aba--ativa { background: #fff; color: var(--dieta-accent, #059669); box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12); }
  `,
})
export class DietaPesoComponent implements OnInit {
  private readonly pesoService = inject(DietaPesoService);
  private readonly alertaService = inject(AlertaService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly historico = this.pesoService.historico.estado;

  /** Aba atual: pesagens ou medidas corporais (?aba=medidas). */
  readonly aba = signal<'peso' | 'medidas'>('peso');
  private readonly medidasPainel = viewChild(DietaMedidasPainelComponent);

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
    if (this.route.snapshot.queryParamMap.get('aba') === 'medidas') this.aba.set('medidas');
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

  trocarAba(aba: 'peso' | 'medidas'): void {
    this.aba.set(aba);
    // Guarda a aba na URL (voltar/recarregar mantém), sem criar entrada no histórico.
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { aba: aba === 'medidas' ? 'medidas' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Botão do cabeçalho: nova pesagem ou novas medidas, conforme a aba. */
  adicionar(): void {
    if (this.aba() === 'medidas') this.medidasPainel()?.abrirNovo();
    else this.abrirNovo();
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
