import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { AlertaService } from '@app/core/services/alerta.service';
import { PesoRegistro } from '@app/shared/models/dieta';
import { DietaPesoService } from '../../../services/dieta-peso.service';
import { dataEfetiva, formatarPeso } from '../../../utils/dieta-datas';
import {
  PESO_MAX,
  PESO_MIN,
  deDatetimeLocal,
  lerNumeroDecimal,
  paraDatetimeLocal,
  validarPesoEntrada,
} from '../../../utils/dieta-validacoes';
import { avisarSucesso } from '../../../utils/dieta-feedback';

function pesoValido(c: AbstractControl): ValidationErrors | null {
  if (!c.value) return null; // "required" cuida do vazio
  const n = lerNumeroDecimal(c.value);
  if (n === null) return { formato: true };
  if (n < PESO_MIN || n > PESO_MAX) return { faixa: true };
  return null;
}

function dataValida(c: AbstractControl): ValidationErrors | null {
  if (!c.value) return null;
  const d = deDatetimeLocal(c.value);
  if (!d) return { formato: true };
  return validarPesoEntrada({ peso: PESO_MIN, dataRegistro: d }) ? { data: true } : null;
}

/** Formulário de cadastro/edição de pesagem. */
@Component({
  selector: 'app-dieta-peso-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './dieta-peso-form.component.html',
  styleUrl: './dieta-peso-form.component.scss',
})
export class DietaPesoFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly pesoService = inject(DietaPesoService);
  private readonly alertaService = inject(AlertaService);

  /** Registro em edição; nulo para nova pesagem. */
  readonly registro = input<PesoRegistro | null>(null);
  /** Último peso conhecido, usado como referência no placeholder. */
  readonly ultimoPeso = input<number | null>(null);
  readonly salvo = output<void>();
  readonly cancelado = output<void>();

  readonly salvando = signal(false);
  readonly erro = signal<string | null>(null);
  readonly edicao = computed(() => !!this.registro());
  readonly maxData = paraDatetimeLocal(new Date());
  readonly PESO_MIN = PESO_MIN;
  readonly PESO_MAX = PESO_MAX;

  readonly form = this.fb.nonNullable.group({
    peso: ['', [Validators.required, pesoValido]],
    dataHora: [paraDatetimeLocal(new Date()), [Validators.required, dataValida]],
  });

  ngOnInit(): void {
    const r = this.registro();
    if (r) {
      this.form.setValue({
        peso: formatarPeso(r.peso).replace(/\./g, ''),
        dataHora: paraDatetimeLocal(dataEfetiva(r)),
      });
    }
  }

  get placeholderPeso(): string {
    const u = this.ultimoPeso();
    return u !== null ? `Último: ${formatarPeso(u)}` : 'Ex.: 78,5';
  }

  /** Ajuste fino de ±0,1 kg (útil na balança, sem abrir o teclado). */
  ajustar(delta: number): void {
    const base = lerNumeroDecimal(this.form.controls.peso.value) ?? this.ultimoPeso();
    if (base === null) return;
    const novo = Math.min(PESO_MAX, Math.max(PESO_MIN, Math.round((base + delta) * 10) / 10));
    this.form.controls.peso.setValue(formatarPeso(novo).replace(/\./g, ''));
    this.form.controls.peso.markAsTouched();
  }

  async salvar(): Promise<void> {
    this.erro.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const peso = lerNumeroDecimal(this.form.controls.peso.value)!;
    const dataRegistro = deDatetimeLocal(this.form.controls.dataHora.value)!;
    const r = this.registro();

    this.salvando.set(true);
    try {
      const res = r
        ? await this.pesoService.atualizar(r.id, { peso, dataRegistro })
        : await this.pesoService.criar({ peso, dataRegistro });

      if (!res.ok) {
        this.erro.set(res.erro);
        return;
      }
      avisarSucesso(
        this.alertaService,
        r ? 'Pesagem atualizada' : 'Pesagem registrada',
        `${formatarPeso(peso)} kg ${r ? 'salvo' : 'registrado'} com sucesso.`,
        res,
      );
      this.salvo.emit();
    } finally {
      this.salvando.set(false);
    }
  }

  invalido(campo: 'peso' | 'dataHora'): boolean {
    const c = this.form.controls[campo];
    return c.invalid && (c.touched || c.dirty);
  }
}
