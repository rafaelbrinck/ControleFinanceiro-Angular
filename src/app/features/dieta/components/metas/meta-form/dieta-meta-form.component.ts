import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertaService } from '@app/core/services/alerta.service';
import { DietaMeta } from '@app/shared/models/dieta';
import { DietaMetasService } from '../../../services/dieta-metas.service';
import {
  CODIGOS_META_SEMANAL,
  TIPOS_META_SEMANAL,
  TipoMetaSemanal,
  ehTipoMetaSemanal,
  validarMetaSemanal,
} from '../../../utils/dieta-metas';
import { lerInteiro } from '../../../utils/dieta-validacoes';
import { avisarSucesso } from '../../../utils/dieta-feedback';

/** Criação/edição/encerramento de meta semanal. */
@Component({
  selector: 'app-dieta-meta-form',
  standalone: true,
  imports: [FormsModule],
  template: `
    <form (ngSubmit)="salvar()" novalidate>
      @if (!meta()) {
        <fieldset class="mb-3">
          <legend class="form-label fw-semibold small text-muted mb-2">O que você quer acompanhar?</legend>
          @if (disponiveis().length === 0) {
            <p class="small text-muted mb-0">Você já tem uma meta ativa de cada tipo. Edite uma delas no card de metas.</p>
          }
          <div class="d-flex flex-column gap-2" role="radiogroup" aria-label="Tipo de meta">
            @for (c of disponiveis(); track c) {
              <button type="button" class="opcao" role="radio" [class.opcao--ativa]="tipo() === c"
                      [attr.aria-checked]="tipo() === c" (click)="escolher(c)">
                <i [class]="'bi ' + defs[c].icone" aria-hidden="true"></i>
                <span class="flex-grow-1 text-start">{{ defs[c].rotulo }} por semana</span>
                @if (tipo() === c) { <i class="bi bi-check-circle-fill" aria-hidden="true"></i> }
              </button>
            }
          </div>
        </fieldset>
      }

      @if (def(); as d) {
        <label for="dietaMetaValor" class="form-label fw-semibold small text-muted mb-2">Meta semanal</label>
        <div class="d-flex align-items-center gap-2 mb-1">
          <button type="button" class="btn btn-light passo" (click)="ajustar(-d.passo)" aria-label="Diminuir">
            <i class="bi bi-dash-lg" aria-hidden="true"></i>
          </button>
          <div class="input-group">
            <input id="dietaMetaValor" name="valor" type="text" inputmode="numeric" class="form-control valor text-center"
                   [ngModel]="valorTexto()" (ngModelChange)="valorTexto.set($event)" [class.is-invalid]="tentou() && !!erroValor()" />
            <span class="input-group-text">{{ d.unidade }}</span>
          </div>
          <button type="button" class="btn btn-light passo" (click)="ajustar(d.passo)" aria-label="Aumentar">
            <i class="bi bi-plus-lg" aria-hidden="true"></i>
          </button>
        </div>
        @if (tentou() && erroValor(); as msg) {
          <p class="small text-danger mb-3">{{ msg }}</p>
        } @else {
          <p class="small text-muted mb-3">{{ previa() }} · semana de segunda a domingo.</p>
        }
      }

      @if (erro(); as mensagem) {
        <div class="alert alert-danger rounded-4 py-2 small d-flex gap-2" role="alert">
          <i class="bi bi-exclamation-triangle-fill mt-1" aria-hidden="true"></i><span>{{ mensagem }}</span>
        </div>
      }

      <div class="d-flex gap-2">
        <button type="button" class="btn btn-light rounded-pill fw-semibold flex-fill acao" (click)="cancelado.emit()" [disabled]="salvando()">Cancelar</button>
        <button type="submit" class="btn btn-success rounded-pill fw-bold flex-fill acao" [disabled]="salvando() || !def()">
          @if (salvando()) {
            <span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> Salvando…
          } @else {
            <i class="bi bi-check-lg me-1" aria-hidden="true"></i> {{ meta() ? 'Salvar meta' : 'Criar meta' }}
          }
        </button>
      </div>

      @if (meta()) {
        <button type="button" class="btn btn-link text-danger w-100 mt-2 fw-semibold small" (click)="encerrar()" [disabled]="salvando()">
          <i class="bi bi-flag me-1" aria-hidden="true"></i> Encerrar esta meta
        </button>
      }
    </form>
  `,
  styles: `
    fieldset { border: 0; padding: 0; min-width: 0; }
    .opcao {
      display: flex; align-items: center; gap: 0.75rem; min-height: 52px; padding: 0.6rem 0.9rem;
      border: 2px solid transparent; border-radius: 1rem; background: #f8fafc; color: #334155; font-weight: 600;
    }
    .opcao--ativa { background: #e0f2fe; border-color: #38bdf8; color: #0369a1; }
    .passo { width: 48px; height: 48px; border-radius: 0.9rem; flex-shrink: 0; }
    .valor { font-size: 1.35rem; font-weight: 700; }
    .input-group .form-control, .input-group-text { min-height: 48px; }
    .acao { min-height: 48px; }
  `,
})
export class DietaMetaFormComponent implements OnInit {
  private readonly metasService = inject(DietaMetasService);
  private readonly alertaService = inject(AlertaService);

  /** Meta em edição; nulo para nova meta. */
  readonly meta = input<DietaMeta | null>(null);
  /** Tipos que já têm meta ativa (não podem ser criados de novo). */
  readonly tiposOcupados = input<readonly string[]>([]);
  readonly salvo = output<void>();
  readonly cancelado = output<void>();

  protected readonly defs = TIPOS_META_SEMANAL;
  protected readonly tipo = signal<TipoMetaSemanal | null>(null);
  protected readonly valorTexto = signal('');
  protected readonly salvando = signal(false);
  protected readonly tentou = signal(false);
  protected readonly erro = signal<string | null>(null);

  protected readonly disponiveis = computed(() =>
    CODIGOS_META_SEMANAL.filter((c) => !this.tiposOcupados().includes(c)),
  );
  protected readonly def = computed(() => {
    const t = this.tipo();
    return t ? TIPOS_META_SEMANAL[t] : null;
  });
  protected readonly valor = computed(() => lerInteiro(this.valorTexto()));
  protected readonly erroValor = computed(() => {
    const t = this.tipo();
    const v = this.valor();
    if (!t) return 'Escolha o tipo de meta.';
    if (v === null) return 'Informe um número inteiro.';
    return validarMetaSemanal(t, v);
  });
  protected readonly previa = computed(() => {
    const d = this.def();
    const v = this.valor();
    return d && v ? d.titulo(v) : '';
  });

  ngOnInit(): void {
    const m = this.meta();
    if (m && ehTipoMetaSemanal(m.tipo)) {
      this.tipo.set(m.tipo);
      this.valorTexto.set(String(Math.round(Number(m.valor_alvo))));
    } else if (!m && this.disponiveis().length) {
      this.escolher(this.disponiveis()[0]!);
    }
  }

  protected escolher(c: TipoMetaSemanal): void {
    this.tipo.set(c);
    this.valorTexto.set(String(TIPOS_META_SEMANAL[c].padrao));
    this.erro.set(null);
  }

  protected ajustar(delta: number): void {
    const d = this.def();
    if (!d) return;
    const atual = this.valor() ?? d.padrao;
    this.valorTexto.set(String(Math.min(d.max, Math.max(d.min, atual + delta))));
  }

  protected async salvar(): Promise<void> {
    this.tentou.set(true);
    this.erro.set(null);
    const t = this.tipo();
    const v = this.valor();
    if (!t || v === null || this.erroValor()) return;

    const m = this.meta();
    this.salvando.set(true);
    try {
      const res = m ? await this.metasService.atualizar(m, v) : await this.metasService.criar(t, v);
      if (!res.ok) {
        this.erro.set(res.erro);
        return;
      }
      avisarSucesso(this.alertaService, m ? 'Meta atualizada' : 'Meta criada', TIPOS_META_SEMANAL[t].titulo(v) + '.', res);
      this.salvo.emit();
    } finally {
      this.salvando.set(false);
    }
  }

  protected encerrar(): void {
    const m = this.meta();
    if (!m) return;
    this.alertaService.confirmar(
      'Encerrar meta',
      `Encerrar a meta "${m.titulo}"? Ela sai do seu painel, mas o registro é mantido.`,
      (ok) => {
        if (ok) void this.executarEncerramento(m);
      },
    );
  }

  private async executarEncerramento(m: DietaMeta): Promise<void> {
    this.salvando.set(true);
    try {
      const res = await this.metasService.desativar(m);
      if (!res.ok) {
        this.erro.set(res.erro);
        return;
      }
      this.alertaService.sucesso('Meta encerrada', 'Você pode criar uma nova meta quando quiser.');
      this.salvo.emit();
    } finally {
      this.salvando.set(false);
    }
  }
}
