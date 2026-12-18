import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { AlertaService } from '@app/core/services/alerta.service';
import { JornadaService } from '@app/core/services/jornada.service';
import { Jornada, TipoJornada } from '@app/shared/models/jornada';
import {
  DIAS_MAX_PONTO_MANUAL,
  diaLocal,
  montarDataHora,
  rotuloDia,
  somarDias,
  validarPontoManual,
} from '../utils/jornada-calculo';

/** "Esqueci de bater o ponto": registra entrada ou saída com dia e hora escolhidos. */
@Component({
  selector: 'app-jornada-ponto-manual',
  standalone: true,
  template: `
    <form class="manual" (submit)="$event.preventDefault(); salvar()" novalidate aria-labelledby="tituloManual">
      <div class="d-flex align-items-center mb-3">
        <h2 id="tituloManual" class="h6 fw-bold mb-0 me-auto"><i class="bi bi-clock-history me-1" aria-hidden="true"></i> Ponto esquecido</h2>
        <button type="button" class="btn btn-light rounded-circle fechar" (click)="fechar.emit()" aria-label="Fechar"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </div>

      <div class="tipos mb-3" role="radiogroup" aria-label="Tipo do ponto">
        <button type="button" role="radio" [attr.aria-checked]="tipo() === 'Entrada'" [class.on]="tipo() === 'Entrada'" (click)="tipo.set('Entrada')">
          <i class="bi bi-box-arrow-in-right me-1" aria-hidden="true"></i> Entrada
        </button>
        <button type="button" role="radio" [attr.aria-checked]="tipo() === 'Saida'" [class.on]="tipo() === 'Saida'" (click)="tipo.set('Saida')">
          <i class="bi bi-box-arrow-right me-1" aria-hidden="true"></i> Saída
        </button>
      </div>

      <div class="d-flex gap-2 mb-2">
        <div class="flex-fill">
          <label class="rotulo" for="manualDia">Dia</label>
          <input id="manualDia" type="date" class="form-control campo" [min]="minimo" [max]="hoje" [value]="dia()" (input)="dia.set($any($event.target).value); erro.set(null)" />
        </div>
        <div class="hora">
          <label class="rotulo" for="manualHora">Hora</label>
          <input id="manualHora" type="time" class="form-control campo" [value]="hora()" (input)="hora.set($any($event.target).value); erro.set(null)" />
        </div>
      </div>
      @if (erro(); as e) {
        <p class="erro" role="alert">{{ e }}</p>
      } @else {
        <p class="dica">Ex.: chegou às 08:00 e esqueceu de bater a entrada. Dá para lançar até {{ maxDias }} dias atrás.</p>
      }

      <div class="d-flex gap-2">
        <button type="button" class="btn btn-light rounded-pill fw-semibold flex-fill acao" (click)="fechar.emit()">Cancelar</button>
        <button type="submit" class="btn rounded-pill fw-bold flex-fill acao salvar" [disabled]="salvando()">
          @if (salvando()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> } @else { Salvar ponto }
        </button>
      </div>
    </form>
  `,
  styles: `
    .manual { padding: 1rem; border-radius: 1.1rem; background: #fff; border: 2px solid var(--jor-suave, #fff7ed);
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05), 0 6px 18px rgba(15, 23, 42, 0.05); }
    .fechar { width: 44px; height: 44px; }
    .tipos { display: flex; gap: 0.25rem; padding: 0.25rem; border-radius: 999px; background: #f1f5f9; }
    .tipos button { flex: 1; min-height: 44px; border: 0; border-radius: 999px; background: none; font-weight: 700; color: #64748b; }
    .tipos button.on { background: #fff; color: var(--jor-forte, #c2410c); box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12); }
    .rotulo { display: block; margin: 0 0 0.3rem 0.15rem; font-size: 0.78rem; font-weight: 700; color: #475569; }
    .campo { min-height: 48px; border-radius: 0.9rem; }
    .hora { width: 7.5rem; flex: none; }
    .dica, .erro { margin: 0 0 0.75rem 0.15rem; font-size: 0.78rem; color: #64748b; }
    .erro { font-weight: 600; color: #b91c1c; }
    .acao { min-height: 48px; }
    .salvar, .salvar:hover, .salvar:disabled { background: var(--jor, #ea580c); color: #fff; }
  `,
})
export class JornadaPontoManualComponent {
  private readonly servico = inject(JornadaService);
  private readonly alerta = inject(AlertaService);

  /** Dia já escolhido na tela e tipo sugerido para ele. */
  readonly diaInicial = input.required<string>();
  readonly tipoInicial = input<TipoJornada>('Entrada');
  readonly registros = input<readonly Jornada[]>([]);
  readonly fechar = output<void>();

  readonly hoje = diaLocal(new Date());
  readonly minimo = somarDias(this.hoje, -DIAS_MAX_PONTO_MANUAL);
  readonly maxDias = DIAS_MAX_PONTO_MANUAL;

  readonly tipo = signal<TipoJornada>('Entrada');
  readonly dia = signal('');
  readonly hora = signal('');
  readonly erro = signal<string | null>(null);
  readonly salvando = signal(false);

  constructor() {
    // Reabrir pelo aviso de "sem saída" com o formulário já aberto troca dia e tipo.
    effect(() => {
      const tipo = this.tipoInicial();
      const dia = this.diaInicial();
      untracked(() => {
        this.tipo.set(tipo);
        this.dia.set(dia);
        this.erro.set(null);
      });
    });
  }

  async salvar(): Promise<void> {
    if (this.salvando()) return;
    const erro = validarPontoManual(this.dia(), this.hora(), this.registros(), new Date());
    this.erro.set(erro);
    if (erro) return;

    const quando = montarDataHora(this.dia(), this.hora())!;
    this.salvando.set(true);
    try {
      const ok = await this.servico.registrarPontoManual(this.tipo(), quando);
      if (!ok) {
        this.alerta.erro('Erro', 'Não foi possível salvar o ponto. Confira a internet e tente de novo.');
        return;
      }
      const nome = this.tipo() === 'Entrada' ? 'Entrada' : 'Saída';
      this.alerta.sucesso('Ponto salvo', `${nome} de ${rotuloDia(this.dia(), this.hoje).toLowerCase()} às ${this.hora()}.`);
      this.fechar.emit();
    } finally {
      this.salvando.set(false);
    }
  }
}
