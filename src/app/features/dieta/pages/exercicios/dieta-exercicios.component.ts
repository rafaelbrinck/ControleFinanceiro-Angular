import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { ExercicioRegistro } from '@app/shared/models/dieta';
import { DietaEmptyStateComponent } from '../../components/empty-state/dieta-empty-state.component';
import { DietaExercicioFormComponent } from '../../components/exercicio/exercicio-form/dieta-exercicio-form.component';
import { DietaExercicioGraficoComponent } from '../../components/exercicio/exercicio-grafico/dieta-exercicio-grafico.component';
import { DietaExercicioHistoricoComponent } from '../../components/exercicio/exercicio-historico/dieta-exercicio-historico.component';
import { DietaPageHeaderComponent } from '../../components/page-header/dieta-page-header.component';
import { DietaSecaoEstadoComponent } from '../../components/secao-estado/dieta-secao-estado.component';
import { DietaSemanaComponent } from '../../components/semana/dieta-semana.component';
import { DietaSheetComponent } from '../../components/sheet/dieta-sheet.component';
import { DietaStatCardComponent } from '../../components/stat-card/dieta-stat-card.component';
import { DietaExercicioService, calcularResumoExercicios } from '../../services/dieta-exercicio.service';
import { dataEfetiva, formatarDuracao } from '../../utils/dieta-datas';

type PainelExercicio = { modo: 'novo' } | { modo: 'editar'; registro: ExercicioRegistro };

const fmtData = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Exercícios — cadastro, edição, exclusão, histórico e estatísticas. */
@Component({
  selector: 'app-dieta-exercicios',
  standalone: true,
  imports: [
    DietaPageHeaderComponent,
    DietaStatCardComponent,
    DietaSemanaComponent,
    DietaEmptyStateComponent,
    DietaSecaoEstadoComponent,
    DietaSheetComponent,
    DietaExercicioFormComponent,
    DietaExercicioGraficoComponent,
    DietaExercicioHistoricoComponent,
  ],
  templateUrl: './dieta-exercicios.component.html',
})
export class DietaExerciciosComponent implements OnInit {
  private readonly exercicioService = inject(DietaExercicioService);
  private readonly alertaService = inject(AlertaService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly historico = this.exercicioService.historico.estado;
  readonly registros = computed(() => this.historico().dados ?? []);

  /** Mesmo cálculo usado pelo dashboard, sobre o mesmo histórico. */
  readonly stats = computed(() => calcularResumoExercicios(this.registros()));

  readonly painel = signal<PainelExercicio | null>(null);
  readonly excluindoId = signal<number | null>(null);

  readonly cardTotal = computed(() => {
    const s = this.stats();
    return s.totalSessoes
      ? { valor: formatarDuracao(s.totalSegundos), detalhe: plural(s.totalSessoes, 'sessão', 'sessões') }
      : { valor: null, detalhe: 'Nenhum exercício' };
  });

  readonly cardSemana = computed(() => {
    const s = this.stats();
    return {
      valor: s.totalSessoes ? formatarDuracao(s.segundosSemana) : null,
      detalhe: s.totalSessoes ? plural(s.sessoesSemana, 'sessão nesta semana', 'sessões nesta semana') : 'Nesta semana',
    };
  });

  readonly cardDias = computed(() => {
    const s = this.stats();
    return {
      valor: s.totalSessoes ? String(s.diasAtivosTotal) : null,
      detalhe: s.totalSessoes
        ? `Sequência atual: ${plural(s.sequenciaAtual, 'dia', 'dias')}`
        : 'Dias com exercício',
    };
  });

  ngOnInit(): void {
    void this.exercicioService.historico.carregar();

    // Atalho do dashboard: /dieta/exercicios?acao=registrar abre o formulário.
    if (this.route.snapshot.queryParamMap.get('acao') === 'registrar') {
      this.painel.set({ modo: 'novo' });
      void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }
  }

  recarregar(): void {
    void this.exercicioService.historico.carregar(true);
  }

  abrirNovo(): void {
    this.painel.set({ modo: 'novo' });
  }

  abrirEdicao(registro: ExercicioRegistro): void {
    this.painel.set({ modo: 'editar', registro });
  }

  fecharPainel(): void {
    this.painel.set(null);
  }

  registroEmEdicao(): ExercicioRegistro | null {
    const p = this.painel();
    return p?.modo === 'editar' ? p.registro : null;
  }

  confirmarExclusao(registro: ExercicioRegistro): void {
    const tipo = registro.tipo_exercicio?.trim() || 'Exercício';
    const quando = fmtData.format(dataEfetiva(registro));
    this.alertaService.confirmar(
      'Excluir exercício',
      `Excluir ${tipo} (${formatarDuracao(registro.tempo)}) de ${quando}? Esta ação não pode ser desfeita.`,
      (confirmado) => {
        if (confirmado) void this.excluir(registro);
      },
    );
  }

  private async excluir(registro: ExercicioRegistro): Promise<void> {
    this.excluindoId.set(registro.id);
    try {
      // A lista só muda após a confirmação do banco (recarga no serviço).
      const res = await this.exercicioService.excluir(registro.id);
      if (res.ok) {
        this.alertaService.sucesso('Exercício excluído', 'O registro foi removido do seu histórico.');
      } else {
        this.alertaService.erro('Não foi possível excluir', res.erro);
      }
    } finally {
      this.excluindoId.set(null);
    }
  }
}
