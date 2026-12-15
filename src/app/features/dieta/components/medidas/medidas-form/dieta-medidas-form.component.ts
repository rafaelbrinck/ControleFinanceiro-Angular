import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { AlertaService } from '@app/core/services/alerta.service';
import { DietaMedidasService } from '../../../services/dieta-medidas.service';
import {
  ChaveMedida,
  MEDIDAS,
  MedidaRegistro,
  OBSERVACAO_MAX,
  ValoresMedidas,
  errosDosValores,
  formatarMedida,
  hojeIso,
  lerMedida,
  validarMedidaEntrada,
} from '../../../utils/dieta-medidas';

/** Cadastro/edição de uma medição (várias medidas no mesmo dia). */
@Component({
  selector: 'app-dieta-medidas-form',
  standalone: true,
  template: `
    <form (submit)="$event.preventDefault(); salvar()" novalidate>
      <label for="medData" class="form-label fw-semibold small text-muted mb-1">Data da medição</label>
      <input id="medData" type="date" class="form-control rounded-4 mb-3 campo" [max]="hoje"
        [value]="data()" (input)="data.set($any($event.target).value)" />

      <button type="button" class="btn btn-link p-0 small fw-semibold text-decoration-none mb-2 como"
        [attr.aria-expanded]="verDicas()" (click)="verDicas.set(!verDicas())">
        <i class="bi bi-rulers me-1" aria-hidden="true"></i> Como medir
        <i class="bi" [class.bi-chevron-down]="!verDicas()" [class.bi-chevron-up]="verDicas()" aria-hidden="true"></i>
      </button>
      @if (verDicas()) {
        <ul class="dicas small text-muted mb-3">
          <li>Meça de manhã, antes de comer, com a fita firme mas sem apertar.</li>
          @for (m of medidas; track m.chave) {
            <li><strong class="text-dark">{{ m.rotulo }}:</strong> {{ m.dica }}</li>
          }
        </ul>
      }

      <p class="small text-muted mb-2">Preencha só o que mediu hoje.</p>
      <div class="grade mb-3">
        @for (m of medidas; track m.chave) {
          <div>
            <div class="d-flex justify-content-between align-items-baseline gap-1 mb-1">
              <label class="form-label small fw-semibold mb-0" [for]="'med-' + m.chave">{{ m.rotulo }}</label>
              @if (sugestao(m.chave); as s) {
                <small class="ult">últ. {{ s }}</small>
              }
            </div>
            <div class="input-group">
              <input [id]="'med-' + m.chave" type="text" inputmode="decimal" autocomplete="off"
                class="form-control campo" [class.is-invalid]="tentou() && !!errosCampos()[m.chave]"
                [value]="textos()[m.chave] ?? ''"
                (input)="alterar(m.chave, $any($event.target).value)" />
              <span class="input-group-text unidade">{{ m.unidade }}</span>
            </div>
            @if (tentou() && errosCampos()[m.chave]; as e) {
              <p class="text-danger erro mb-0">{{ e }}</p>
            }
          </div>
        }
      </div>

      <label for="medObs" class="form-label fw-semibold small text-muted mb-1">Observação <span class="fw-normal">(opcional)</span></label>
      <textarea id="medObs" class="form-control rounded-4 mb-3" rows="2" [attr.maxlength]="OBS_MAX"
        placeholder="Ex.: medido na academia" [value]="obs()" (input)="obs.set($any($event.target).value)"></textarea>

      @if (erro(); as mensagem) {
        <div class="alert alert-danger rounded-4 py-2 small d-flex gap-2 align-items-start" role="alert">
          <i class="bi bi-exclamation-triangle-fill mt-1" aria-hidden="true"></i>
          <span>{{ mensagem }}</span>
        </div>
      }

      <div class="d-flex gap-2">
        <button type="button" class="btn btn-light rounded-pill fw-semibold flex-fill acao" (click)="cancelado.emit()" [disabled]="salvando()">
          Cancelar
        </button>
        <button type="submit" class="btn btn-success rounded-pill fw-bold flex-fill acao" [disabled]="salvando()">
          @if (salvando()) {
            <span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> Salvando…
          } @else {
            <i class="bi bi-check-lg me-1" aria-hidden="true"></i> {{ registro() ? 'Salvar alterações' : 'Registrar' }}
          }
        </button>
      </div>
    </form>
  `,
  styles: `
    .grade { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
    .campo { min-height: 48px; font-size: 1.05rem; }
    .grade .campo { border-radius: 0.9rem 0 0 0.9rem; font-weight: 700; }
    .unidade { border-radius: 0 0.9rem 0.9rem 0; min-width: 44px; justify-content: center; color: #64748b; }
    .ult { font-size: 0.7rem; color: #94a3b8; white-space: nowrap; }
    .erro { font-size: 0.75rem; margin-top: 0.2rem; }
    .como { min-height: 36px; color: var(--dieta-accent, #059669); }
    .dicas { padding-left: 1.1rem; display: grid; gap: 0.25rem; }
    .acao { min-height: 48px; }
  `,
})
export class DietaMedidasFormComponent implements OnInit {
  private readonly service = inject(DietaMedidasService);
  private readonly alerta = inject(AlertaService);

  /** Medição em edição; nula para uma nova. */
  readonly registro = input<MedidaRegistro | null>(null);
  /** Últimos valores conhecidos, sugeridos no campo vazio. */
  readonly ultimos = input<ValoresMedidas>({});
  readonly salvo = output<void>();
  readonly cancelado = output<void>();

  protected readonly medidas = MEDIDAS;
  protected readonly OBS_MAX = OBSERVACAO_MAX;
  protected readonly hoje = hojeIso();

  protected readonly data = signal(this.hoje);
  protected readonly textos = signal<Partial<Record<ChaveMedida, string>>>({});
  protected readonly obs = signal('');
  protected readonly verDicas = signal(false);
  protected readonly tentou = signal(false);
  protected readonly salvando = signal(false);
  protected readonly erro = signal<string | null>(null);

  private readonly valores = computed<ValoresMedidas>(() => {
    const v: ValoresMedidas = {};
    for (const m of MEDIDAS) v[m.chave] = lerMedida(this.textos()[m.chave]);
    return v;
  });
  protected readonly errosCampos = computed(() => errosDosValores(this.valores()));

  ngOnInit(): void {
    const r = this.registro();
    if (!r) return;
    this.data.set(r.data_medicao);
    this.obs.set(r.observacao ?? '');
    const t: Partial<Record<ChaveMedida, string>> = {};
    for (const m of MEDIDAS) {
      const v = r[m.chave];
      if (v != null) t[m.chave] = formatarMedida(v);
    }
    this.textos.set(t);
  }

  protected sugestao(chave: ChaveMedida): string | null {
    const u = this.ultimos()[chave];
    return u != null ? formatarMedida(u) : null;
  }

  protected alterar(chave: ChaveMedida, valor: string): void {
    this.textos.update((t) => ({ ...t, [chave]: valor }));
  }

  protected async salvar(): Promise<void> {
    this.tentou.set(true);
    this.erro.set(null);
    const entrada = { dataMedicao: this.data(), valores: this.valores(), observacao: this.obs() };
    const invalido = validarMedidaEntrada(entrada);
    if (invalido) {
      this.erro.set(invalido);
      return;
    }
    const r = this.registro();
    this.salvando.set(true);
    try {
      const res = r ? await this.service.atualizar(r.id, entrada) : await this.service.criar(entrada);
      if (!res.ok) {
        this.erro.set(res.erro);
        return;
      }
      this.alerta.sucesso(r ? 'Medidas atualizadas' : 'Medidas registradas', 'Sua evolução foi atualizada.');
      this.salvo.emit();
    } finally {
      this.salvando.set(false);
    }
  }
}
