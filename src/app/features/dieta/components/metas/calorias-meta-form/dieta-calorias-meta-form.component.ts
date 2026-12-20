import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertaService } from '@app/core/services/alerta.service';
import { DietaMetasService } from '../../../services/dieta-metas.service';
import {
  META_CALORIAS_MAX,
  META_CALORIAS_MIN,
  lerCalorias,
  validarMetaCalorias,
} from '../../../utils/dieta-alimentacao';
import { formatarInteiro } from '../../../utils/dieta-datas';
import { avisarSucesso } from '../../../utils/dieta-feedback';
import { DietaCalculadoraMetaComponent } from '../calculadora-meta/dieta-calculadora-meta.component';

const PASSO = 50;
const PADRAO = 2000;

/** Definição/remoção da meta diária de calorias (dieta_perfil.meta_calorias). */
@Component({
  selector: 'app-dieta-calorias-meta-form',
  standalone: true,
  imports: [FormsModule, DietaCalculadoraMetaComponent],
  template: `
    @if (calculando()) {
      <app-dieta-calculadora-meta (aplicado)="salvo.emit()" (voltar)="calculando.set(false)" />
    } @else {
    <button type="button" class="btn calcular w-100 mb-3" (click)="calculando.set(true)">
      <i class="bi bi-calculator me-2" aria-hidden="true"></i>
      <span class="text-start flex-grow-1">
        <span class="d-block fw-bold">Calcular para mim</span>
        <span class="d-block small text-muted">Pela sua altura, idade, atividade e objetivo (inclui proteína)</span>
      </span>
      <i class="bi bi-chevron-right" aria-hidden="true"></i>
    </button>
    <form (ngSubmit)="salvar()" novalidate>
      <label for="dietaMetaKcal" class="form-label fw-semibold small text-muted mb-2">Calorias por dia</label>
      <div class="d-flex align-items-center gap-2 mb-1">
        <button type="button" class="btn btn-light passo" (click)="ajustar(-passo)" aria-label="Diminuir 50 kcal">
          <i class="bi bi-dash-lg" aria-hidden="true"></i>
        </button>
        <div class="input-group">
          <input id="dietaMetaKcal" name="kcal" type="text" inputmode="numeric" class="form-control valor text-center"
                 [ngModel]="texto()" (ngModelChange)="texto.set($event)" [class.is-invalid]="tentou() && !!erroValor()" />
          <span class="input-group-text">kcal</span>
        </div>
        <button type="button" class="btn btn-light passo" (click)="ajustar(passo)" aria-label="Aumentar 50 kcal">
          <i class="bi bi-plus-lg" aria-hidden="true"></i>
        </button>
      </div>
      @if (tentou() && erroValor(); as msg) {
        <p class="small text-danger mb-3">{{ msg }}</p>
      } @else {
        <p class="small text-muted mb-3">
          Entre {{ fmt(min) }} e {{ fmt(max) }} kcal. Se tiver dúvida, peça orientação a um nutricionista.
        </p>
      }

      @if (erro(); as mensagem) {
        <div class="alert alert-danger rounded-4 py-2 small d-flex gap-2" role="alert">
          <i class="bi bi-exclamation-triangle-fill mt-1" aria-hidden="true"></i><span>{{ mensagem }}</span>
        </div>
      }

      <div class="d-flex gap-2">
        <button type="button" class="btn btn-light rounded-pill fw-semibold flex-fill acao" (click)="cancelado.emit()" [disabled]="salvando()">Cancelar</button>
        <button type="submit" class="btn btn-success rounded-pill fw-bold flex-fill acao" [disabled]="salvando()">
          @if (salvando()) {
            <span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> Salvando…
          } @else {
            <i class="bi bi-check-lg me-1" aria-hidden="true"></i> Salvar meta
          }
        </button>
      </div>
      @if (metaAtual() !== null) {
        <button type="button" class="btn btn-link text-danger w-100 mt-2 fw-semibold small" (click)="remover()" [disabled]="salvando()">
          <i class="bi bi-x-circle me-1" aria-hidden="true"></i> Remover meta de calorias
        </button>
      }
    </form>
    }
  `,
  styles: `
    .passo { width: 48px; height: 48px; border-radius: 0.9rem; flex-shrink: 0; }
    .valor { font-size: 1.35rem; font-weight: 700; }
    .input-group .form-control, .input-group-text { min-height: 48px; }
    .acao { min-height: 48px; }
    .calcular { display: flex; align-items: center; gap: 0.25rem; min-height: 60px; border-radius: 1rem;
                background: var(--area-fundo, #f0fdf4); border: 1px solid var(--area-borda, #bbf7d0); color: var(--area-forte, #047857); text-align: left; }
  `,
})
export class DietaCaloriasMetaFormComponent implements OnInit {
  private readonly metasService = inject(DietaMetasService);
  private readonly alertaService = inject(AlertaService);

  readonly metaAtual = input<number | null>(null);
  readonly salvo = output<void>();
  readonly cancelado = output<void>();

  protected readonly passo = PASSO;
  protected readonly min = META_CALORIAS_MIN;
  protected readonly max = META_CALORIAS_MAX;
  protected readonly fmt = formatarInteiro;
  protected readonly texto = signal(String(PADRAO));
  protected readonly salvando = signal(false);
  protected readonly tentou = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly calculando = signal(false);

  protected readonly valor = computed(() => lerCalorias(this.texto()));
  protected readonly erroValor = computed(() => {
    const v = this.valor();
    return v === null ? 'Informe um número inteiro de calorias.' : validarMetaCalorias(v);
  });

  ngOnInit(): void {
    const m = this.metaAtual();
    if (m !== null) this.texto.set(String(m));
  }

  protected ajustar(delta: number): void {
    const atual = this.valor() ?? PADRAO;
    const novo = Math.round((atual + delta) / PASSO) * PASSO;
    this.texto.set(String(Math.min(META_CALORIAS_MAX, Math.max(META_CALORIAS_MIN, novo))));
  }

  protected async salvar(): Promise<void> {
    this.tentou.set(true);
    const v = this.valor();
    if (v === null || this.erroValor()) return;
    await this.executar(v, 'Meta de calorias salva', `Sua meta agora é ${formatarInteiro(v)} kcal por dia.`);
  }

  protected remover(): void {
    this.alertaService.confirmar('Remover meta de calorias', 'Remover sua meta diária de calorias?', (ok) => {
      if (ok) void this.executar(null, 'Meta removida', 'Você pode definir uma nova meta quando quiser.');
    });
  }

  private async executar(valor: number | null, titulo: string, msg: string): Promise<void> {
    this.erro.set(null);
    this.salvando.set(true);
    try {
      const res = await this.metasService.salvarMetaCalorias(valor);
      if (!res.ok) {
        this.erro.set(res.erro);
        return;
      }
      avisarSucesso(this.alertaService, titulo, msg, res);
      this.salvo.emit();
    } finally {
      this.salvando.set(false);
    }
  }
}
