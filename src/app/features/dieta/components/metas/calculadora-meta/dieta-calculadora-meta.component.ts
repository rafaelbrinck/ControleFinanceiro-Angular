import { Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertaService } from '@app/core/services/alerta.service';
import { DietaMetasService } from '../../../services/dieta-metas.service';
import { DietaPesoService } from '../../../services/dieta-peso.service';
import {
  DadosCalculo,
  NIVEIS_ATIVIDADE,
  NivelAtividade,
  OBJETIVOS,
  ObjetivoMeta,
  SexoBiologico,
  calcularIdade,
  calcularMeta,
  validarDadosCalculo,
} from '../../../utils/dieta-calculo';
import { formatarInteiro } from '../../../utils/dieta-datas';
import { avisarSucesso } from '../../../utils/dieta-feedback';
import { lerNumeroDecimal } from '../../../utils/dieta-validacoes';

/** Calculadora de meta: estima o gasto diário e sugere calorias e proteína. */
@Component({
  selector: 'app-dieta-calculadora-meta',
  standalone: true,
  imports: [FormsModule],
  template: `
    @if (carregando()) {
      <p class="small text-muted py-3 text-center">
        <span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> Carregando seus dados…
      </p>
    } @else {
      <form (ngSubmit)="aplicar()" novalidate autocomplete="off">
        <fieldset class="mb-3">
          <legend class="rotulo">Sexo biológico</legend>
          <div class="d-flex gap-2">
            @for (s of sexos; track s.codigo) {
              <button type="button" class="btn chip flex-fill" [class.chip--ativo]="sexo() === s.codigo"
                      [attr.aria-pressed]="sexo() === s.codigo" (click)="sexo.set(s.codigo)">{{ s.rotulo }}</button>
            }
          </div>
        </fieldset>

        <div class="row g-2 mb-3">
          <div class="col-12 col-sm-5">
            <div class="form-floating">
              <input id="calcNasc" name="nasc" type="date" class="form-control rounded-4" [max]="hojeIso"
                     [ngModel]="nascimento()" (ngModelChange)="nascimento.set($event)" />
              <label for="calcNasc">Nascimento</label>
            </div>
          </div>
          <div class="col-6 col-sm-3">
            <div class="form-floating">
              <input id="calcAltura" name="altura" type="text" inputmode="numeric" class="form-control rounded-4" placeholder="170"
                     [ngModel]="altura()" (ngModelChange)="altura.set($event)" />
              <label for="calcAltura">Altura (cm)</label>
            </div>
          </div>
          <div class="col-6 col-sm-4">
            <div class="form-floating">
              <input id="calcPeso" name="peso" type="text" inputmode="decimal" class="form-control rounded-4" placeholder="70"
                     [ngModel]="peso()" (ngModelChange)="peso.set($event)" />
              <label for="calcPeso">Peso atual (kg)</label>
            </div>
          </div>
        </div>

        <fieldset class="mb-3">
          <legend class="rotulo">Nível de atividade</legend>
          <div class="d-flex flex-column gap-1">
            @for (n of niveis; track n.codigo) {
              <button type="button" class="btn opcao" [class.opcao--ativa]="nivel() === n.codigo"
                      [attr.aria-pressed]="nivel() === n.codigo" (click)="nivel.set(n.codigo)">
                <span class="fw-semibold">{{ n.rotulo }}</span>
                <span class="small text-muted">{{ n.descricao }}</span>
              </button>
            }
          </div>
        </fieldset>

        <fieldset class="mb-3">
          <legend class="rotulo">Objetivo</legend>
          <div class="d-flex gap-2">
            @for (o of objetivos; track o.codigo) {
              <button type="button" class="btn chip flex-fill d-flex flex-column align-items-center py-2"
                      [class.chip--ativo]="objetivo() === o.codigo" [attr.aria-pressed]="objetivo() === o.codigo"
                      (click)="objetivo.set(o.codigo)">
                <i [class]="'bi ' + o.icone" aria-hidden="true"></i>
                <span class="small fw-semibold">{{ o.rotulo }}</span>
              </button>
            }
          </div>
        </fieldset>

        @switch (calculo().tipo) {
          @case ('ok') {
            @let r = resultado()!;
            <div class="resultado mb-2" aria-live="polite">
              <div class="d-flex justify-content-between small text-muted">
                <span>Gasto diário estimado</span><span>{{ fmt(r.gasto) }} kcal</span>
              </div>
              <div class="d-flex justify-content-between align-items-end mt-1">
                <span class="fw-semibold text-dark">Meta sugerida</span>
                <span class="meta">{{ fmt(r.metaCalorias) }} kcal</span>
              </div>
              <div class="d-flex justify-content-between mt-1">
                <span class="fw-semibold text-dark">Proteína</span>
                <span class="fw-bold text-dark">{{ r.metaProteinas }} g/dia</span>
              </div>
              @if (r.limitadaPeloPiso) {
                <p class="small text-muted mb-0 mt-2">Ajustada para não ficar abaixo do mínimo seguro.</p>
              }
            </div>
          }
          @case ('erro') {
            <p class="small text-danger mb-2">{{ erroCalculo() }}</p>
          }
        }
        <p class="small text-muted mb-3">
          Estimativa de referência (fórmula de Mifflin-St Jeor). Para um plano individual, procure um nutricionista.
        </p>

        @if (erro(); as mensagem) {
          <div class="alert alert-danger rounded-4 py-2 small d-flex gap-2" role="alert">
            <i class="bi bi-exclamation-triangle-fill mt-1" aria-hidden="true"></i><span>{{ mensagem }}</span>
          </div>
        }

        <div class="d-flex gap-2">
          <button type="button" class="btn btn-light rounded-pill fw-semibold flex-fill acao" (click)="voltar.emit()" [disabled]="salvando()">
            Voltar
          </button>
          <button type="submit" class="btn btn-success rounded-pill fw-bold flex-fill acao" [disabled]="salvando() || calculo().tipo !== 'ok'">
            @if (salvando()) {
              <span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> Salvando…
            } @else {
              <i class="bi bi-check-lg me-1" aria-hidden="true"></i> Usar estas metas
            }
          </button>
        </div>
      </form>
    }
  `,
  styles: `
    fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
    .rotulo { font-size: 0.8rem; font-weight: 600; color: #64748b; margin-bottom: 0.35rem; }
    .chip { min-height: 44px; border-radius: 0.9rem; background: #f8fafc; border: 2px solid transparent; color: #475569; }
    .chip--ativo { background: var(--area-suave, #d1fae5); border-color: var(--area, #059669); color: var(--area-forte, #047857); }
    .opcao { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; min-height: 46px;
             text-align: left; border-radius: 0.9rem; background: #f8fafc; border: 2px solid transparent; }
    .opcao--ativa { background: var(--area-suave, #d1fae5); border-color: var(--area, #059669); }
    .resultado { padding: 0.8rem 1rem; border-radius: 1rem; background: #f0fdf4; }
    .meta { font-size: 1.4rem; font-weight: 800; color: var(--area-forte, #047857); }
    .acao { min-height: 48px; }
  `,
})
export class DietaCalculadoraMetaComponent implements OnInit {
  private readonly metas = inject(DietaMetasService);
  private readonly pesoService = inject(DietaPesoService);
  private readonly alertaService = inject(AlertaService);

  readonly aplicado = output<void>();
  readonly voltar = output<void>();

  protected readonly niveis = NIVEIS_ATIVIDADE;
  protected readonly objetivos = OBJETIVOS;
  protected readonly sexos: readonly { codigo: SexoBiologico; rotulo: string }[] = [
    { codigo: 'F', rotulo: 'Feminino' },
    { codigo: 'M', rotulo: 'Masculino' },
  ];
  protected readonly fmt = formatarInteiro;
  protected readonly hojeIso = new Date().toISOString().slice(0, 10);

  protected readonly carregando = signal(true);
  protected readonly salvando = signal(false);
  protected readonly erro = signal<string | null>(null);

  protected readonly sexo = signal<SexoBiologico | null>(null);
  protected readonly nascimento = signal('');
  protected readonly altura = signal('');
  protected readonly peso = signal('');
  protected readonly nivel = signal<NivelAtividade | null>(null);
  protected readonly objetivo = signal<ObjetivoMeta | null>(null);

  protected readonly calculo = computed<{ tipo: 'vazio' } | { tipo: 'erro'; erro: string } | { tipo: 'ok' }>(() => {
    const preenchido = this.sexo() && this.nascimento() && this.altura().trim() && this.peso().trim() && this.nivel() && this.objetivo();
    if (!preenchido) return { tipo: 'vazio' };
    const erro = validarDadosCalculo(this.dados());
    return erro ? { tipo: 'erro', erro } : { tipo: 'ok' };
  });

  protected readonly erroCalculo = computed(() => {
    const c = this.calculo();
    return c.tipo === 'erro' ? c.erro : null;
  });

  protected readonly resultado = computed(() =>
    this.calculo().tipo === 'ok' ? calcularMeta(this.dados() as DadosCalculo) : null,
  );

  async ngOnInit(): Promise<void> {
    try {
      await this.pesoService.resumo.carregar();
      const pesoAtual = this.pesoService.resumo.estado().dados?.atual?.peso;
      if (pesoAtual) this.peso.set(String(pesoAtual).replace('.', ','));

      const p = await this.metas.carregarPerfilCalculo();
      this.sexo.set(p.sexo);
      this.nascimento.set(p.dataNascimento ?? '');
      this.altura.set(p.alturaCm ? String(p.alturaCm) : '');
      this.nivel.set(NIVEIS_ATIVIDADE.find((n) => n.codigo === p.nivelAtividade)?.codigo ?? null);
      this.objetivo.set(OBJETIVOS.find((o) => o.codigo === p.objetivo)?.codigo ?? null);
    } finally {
      this.carregando.set(false);
    }
  }

  private dados(): Partial<DadosCalculo> {
    return {
      sexo: this.sexo() ?? undefined,
      idade: calcularIdade(this.nascimento()) ?? undefined,
      alturaCm: Number(this.altura().trim()) || undefined,
      pesoKg: lerNumeroDecimal(this.peso()) ?? undefined,
      nivel: this.nivel() ?? undefined,
      objetivo: this.objetivo() ?? undefined,
    };
  }

  protected async aplicar(): Promise<void> {
    const r = this.resultado();
    if (!r || this.salvando()) return;
    this.erro.set(null);
    this.salvando.set(true);
    try {
      const res = await this.metas.salvarCalculo(
        {
          sexo: this.sexo()!,
          dataNascimento: this.nascimento(),
          alturaCm: Number(this.altura().trim()),
          nivel: this.nivel()!,
          objetivo: this.objetivo()!,
        },
        r.metaCalorias,
        r.metaProteinas,
      );
      if (!res.ok) {
        this.erro.set(res.erro);
        return;
      }
      avisarSucesso(
        this.alertaService,
        'Metas atualizadas',
        `${formatarInteiro(r.metaCalorias)} kcal e ${r.metaProteinas} g de proteína por dia.`,
        res,
      );
      this.aplicado.emit();
    } finally {
      this.salvando.set(false);
    }
  }
}
