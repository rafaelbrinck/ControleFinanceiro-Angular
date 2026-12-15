import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertaService } from '@app/core/services/alerta.service';
import { DietaMetasService } from '../../../services/dieta-metas.service';
import { formatarPeso } from '../../../utils/dieta-datas';
import { validarPesoMeta } from '../../../utils/dieta-metas';
import { lerNumeroDecimal } from '../../../utils/dieta-validacoes';
import { avisarSucesso } from '../../../utils/dieta-feedback';

/** Definição/remoção da meta de peso (dieta_perfil.peso_meta). */
@Component({
  selector: 'app-dieta-peso-meta-form',
  standalone: true,
  imports: [FormsModule],
  template: `
    <form (ngSubmit)="salvar()" novalidate>
      <div class="form-floating mb-1">
        <input id="dietaPesoMeta" name="pesoMeta" type="text" inputmode="decimal" class="form-control rounded-4 valor"
               placeholder="70,0" [ngModel]="texto()" (ngModelChange)="texto.set($event)"
               [class.is-invalid]="tentou() && !!erroValor()" />
        <label for="dietaPesoMeta">Peso desejado (kg)</label>
      </div>
      @if (tentou() && erroValor(); as msg) {
        <p class="small text-danger mb-3">{{ msg }}</p>
      } @else if (pesoAtual() !== null) {
        <p class="small text-muted mb-3">Seu peso mais recente: <strong class="text-dark">{{ fmt(pesoAtual()!) }} kg</strong></p>
      } @else {
        <p class="small text-muted mb-3">Registre uma pesagem para acompanhar quanto falta.</p>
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
          <i class="bi bi-x-circle me-1" aria-hidden="true"></i> Remover meta de peso
        </button>
      }
    </form>
  `,
  styles: `
    .valor { font-size: 1.35rem; font-weight: 700; }
    .acao { min-height: 48px; }
  `,
})
export class DietaPesoMetaFormComponent implements OnInit {
  private readonly metasService = inject(DietaMetasService);
  private readonly alertaService = inject(AlertaService);

  readonly metaAtual = input<number | null>(null);
  readonly pesoAtual = input<number | null>(null);
  readonly salvo = output<void>();
  readonly cancelado = output<void>();

  protected readonly fmt = formatarPeso;
  protected readonly texto = signal('');
  protected readonly salvando = signal(false);
  protected readonly tentou = signal(false);
  protected readonly erro = signal<string | null>(null);

  protected readonly valor = computed(() => lerNumeroDecimal(this.texto()));
  protected readonly erroValor = computed(() => {
    const v = this.valor();
    return v === null ? 'Informe um peso válido, como 72,5.' : validarPesoMeta(v);
  });

  ngOnInit(): void {
    const m = this.metaAtual();
    if (m !== null) this.texto.set(formatarPeso(m));
  }

  protected async salvar(): Promise<void> {
    this.tentou.set(true);
    const v = this.valor();
    if (v === null || this.erroValor()) return;
    await this.executar(v, 'Meta de peso salva', `Sua meta agora é ${formatarPeso(v)} kg.`);
  }

  protected remover(): void {
    this.alertaService.confirmar('Remover meta de peso', 'Remover sua meta de peso?', (ok) => {
      if (ok) void this.executar(null, 'Meta removida', 'Você pode definir uma nova meta quando quiser.');
    });
  }

  private async executar(valor: number | null, titulo: string, msg: string): Promise<void> {
    this.erro.set(null);
    this.salvando.set(true);
    try {
      const res = await this.metasService.salvarPesoMeta(valor);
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
