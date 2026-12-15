import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LoginService } from '@app/core/auth/services/login.service';
import { DietaConquistasCardComponent } from '../../components/dashboard/conquistas-card/dieta-conquistas-card.component';
import { DietaExerciciosCardComponent } from '../../components/dashboard/exercicios-card/dieta-exercicios-card.component';
import { DietaMetasCardComponent } from '../../components/dashboard/metas-card/dieta-metas-card.component';
import { DietaNivelCardComponent } from '../../components/dashboard/nivel-card/dieta-nivel-card.component';
import { DietaPesoCardComponent } from '../../components/dashboard/peso-card/dieta-peso-card.component';
import { DietaSequenciaCardComponent } from '../../components/dashboard/sequencia-card/dieta-sequencia-card.component';
import { DietaConquistasService } from '../../services/dieta-conquistas.service';
import { DietaExercicioService } from '../../services/dieta-exercicio.service';
import { DietaGamificacaoService } from '../../services/dieta-gamificacao.service';
import { DietaMetasService, calcularProgressoMetas } from '../../services/dieta-metas.service';
import { DietaPesoService } from '../../services/dieta-peso.service';
import { DietaSheetComponent } from '../../components/sheet/dieta-sheet.component';
import { DietaMetaFormComponent } from '../../components/metas/meta-form/dieta-meta-form.component';
import { DietaPesoMetaFormComponent } from '../../components/metas/peso-meta-form/dieta-peso-meta-form.component';
import { DietaCaloriasMetaFormComponent } from '../../components/metas/calorias-meta-form/dieta-calorias-meta-form.component';
import { DietaAlimentacaoCardComponent } from '../../components/dashboard/alimentacao-card/dieta-alimentacao-card.component';
import { DietaAlimentacaoService } from '../../services/dieta-alimentacao.service';
import { DietaAguaCardComponent } from '../../components/agua/agua-card/dieta-agua-card.component';
import { DietaLembretesCardComponent } from '../../components/lembretes/dieta-lembretes-card.component';
import { DietaDuplaCardComponent } from '../../components/dashboard/dupla-card/dieta-dupla-card.component';
import { DietaResumoSemanalComponent } from '../../components/dashboard/resumo-semanal/dieta-resumo-semanal.component';
import { DietaMeta } from '@app/shared/models/dieta';
import { calcularProgressoPesoMeta } from '../../utils/dieta-metas';

type PainelMeta =
  | { modo: 'nova' }
  | { modo: 'editar'; meta: DietaMeta }
  | { modo: 'peso' }
  | { modo: 'calorias' };

const MENSAGENS_PADRAO = [
  'Pequenos passos todos os dias fazem a diferença.',
  'Constância vence intensidade. Bora registrar o dia?',
  'Seu progresso é construído um registro de cada vez.',
];

/**
 * Dashboard do módulo Dieta.
 * Cada seção carrega de forma independente: uma falha não impede as demais.
 */
@Component({
  selector: 'app-dieta-inicio',
  standalone: true,
  imports: [
    RouterLink,
    DietaNivelCardComponent,
    DietaPesoCardComponent,
    DietaExerciciosCardComponent,
    DietaSequenciaCardComponent,
    DietaMetasCardComponent,
    DietaConquistasCardComponent,
    DietaSheetComponent,
    DietaMetaFormComponent,
    DietaPesoMetaFormComponent,
    DietaCaloriasMetaFormComponent,
    DietaAlimentacaoCardComponent,
    DietaAguaCardComponent,
    DietaResumoSemanalComponent,
    DietaDuplaCardComponent,
    DietaLembretesCardComponent,
  ],
  templateUrl: './dieta-inicio.component.html',
  styleUrl: './dieta-inicio.component.scss',
})
export class DietaInicioComponent implements OnInit {
  private readonly loginService = inject(LoginService);
  private readonly pesoService = inject(DietaPesoService);
  private readonly exercicioService = inject(DietaExercicioService);
  private readonly gamificacaoService = inject(DietaGamificacaoService);
  private readonly metasService = inject(DietaMetasService);
  private readonly conquistasService = inject(DietaConquistasService);
  private readonly alimentacaoService = inject(DietaAlimentacaoService);

  readonly primeiroNome = signal<string | null>(null);

  readonly peso = this.pesoService.resumo.estado;
  readonly exercicios = this.exercicioService.resumo.estado;
  readonly gamificacao = this.gamificacaoService.resumo.estado;
  readonly metas = this.metasService.ativas.estado;
  readonly conquistas = this.conquistasService.recentes.estado;
  readonly alimentacao = this.alimentacaoService.resumo.estado;

  readonly saudacao = computed(() => {
    const h = new Date().getHours();
    if (h >= 5 && h < 12) return 'Bom dia';
    if (h >= 12 && h < 18) return 'Boa tarde';
    return 'Boa noite';
  });

  /** Mensagem baseada nos dados reais quando disponíveis. */
  readonly mensagem = computed(() => {
    const ex = this.exercicios().dados;
    if (ex?.exercitouHoje && ex.sequenciaAtual > 1) {
      return `${ex.sequenciaAtual} dias seguidos de treino. Mandou bem!`;
    }
    if (ex?.exercitouHoje) return 'Treino de hoje registrado. Mandou bem!';
    if (ex && ex.sequenciaAtual > 0) return 'Treine hoje para manter sua sequência viva!';
    const al = this.alimentacao().dados;
    if (al && al.hoje.itens === 0 && new Date().getHours() >= 10) {
      return 'Que tal registrar o que você comeu hoje? Cada refeição vale XP.';
    }
    if (al?.metaCalorias && al.hoje.itens > 0) {
      const restam = al.metaCalorias - al.hoje.calorias;
      if (restam >= 0) return `Restam ${restam.toLocaleString('pt-BR')} kcal para a sua meta de hoje.`;
    }
    return MENSAGENS_PADRAO[new Date().getDate() % MENSAGENS_PADRAO.length]!;
  });

  readonly nivelAtual = computed(() => {
    const g = this.gamificacao();
    return g.estado === 'pronto' && g.dados?.niveisConfigurados ? g.dados.progresso.atual : null;
  });

  readonly progressoMetas = computed(() =>
    calcularProgressoMetas(
      this.metas().dados ?? [],
      this.exercicios().dados,
      this.peso().dados,
    ),
  );

  /** Meta de peso do perfil com a distância a partir da pesagem mais recente. */
  readonly pesoMeta = computed(() => {
    const r = this.peso().dados;
    return r?.pesoMeta != null ? calcularProgressoPesoMeta(r.pesoMeta, r.atual?.peso ?? null) : null;
  });

  readonly tiposOcupados = computed(() => (this.metas().dados ?? []).map((m) => m.tipo));

  readonly painelMeta = signal<PainelMeta | null>(null);

  readonly tituloPainel = computed(() => {
    const p = this.painelMeta();
    if (p?.modo === 'peso') return 'Meta de peso';
    if (p?.modo === 'calorias') return 'Meta diária de calorias';
    return p?.modo === 'editar' ? 'Editar meta' : 'Nova meta semanal';
  });

  metaEmEdicao(): DietaMeta | null {
    const p = this.painelMeta();
    return p?.modo === 'editar' ? p.meta : null;
  }

  ngOnInit(): void {
    void this.carregarNome();
    // Requisições em paralelo; cada serviço usa cache e não repete a busca.
    void this.pesoService.resumo.carregar();
    void this.exercicioService.resumo.carregar();
    void this.gamificacaoService.resumo.carregar();
    void this.metasService.ativas.carregar();
    void this.conquistasService.recentes.carregar();
    void this.alimentacaoService.resumo.carregar();
  }

  recarregarAlimentacao(): void {
    void this.alimentacaoService.resumo.carregar(true);
  }

  recarregarPeso(): void {
    void this.pesoService.resumo.carregar(true);
  }

  recarregarExercicios(): void {
    void this.exercicioService.resumo.carregar(true);
  }

  recarregarGamificacao(): void {
    void this.gamificacaoService.resumo.carregar(true);
  }

  recarregarMetas(): void {
    void this.metasService.ativas.carregar(true);
  }

  recarregarConquistas(): void {
    void this.conquistasService.recentes.carregar(true);
  }

  private async carregarNome(): Promise<void> {
    const user = await this.loginService.getUser();
    const nome = user?.nome?.trim() || user?.username?.trim();
    if (nome) {
      this.primeiroNome.set(nome.split(/[\s@]/)[0] || null);
    }
  }
}
