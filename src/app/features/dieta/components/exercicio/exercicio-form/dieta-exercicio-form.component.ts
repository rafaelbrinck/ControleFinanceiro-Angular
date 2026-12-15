import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { AlertaService } from '@app/core/services/alerta.service';
import { ExercicioRegistro } from '@app/shared/models/dieta';
import { DietaExercicioService } from '../../../services/dieta-exercicio.service';
import { dataEfetiva, formatarDuracao } from '../../../utils/dieta-datas';
import {
  TIPOS_EXERCICIO,
  TIPO_MAX,
  TIPO_OUTRO,
  encontrarTipo,
} from '../../../utils/dieta-tipos-exercicio';
import {
  DURACAO_MAX_SEGUNDOS,
  deDatetimeLocal,
  horasMinutosParaSegundos,
  lerInteiro,
  paraDatetimeLocal,
  segundosParaHorasMinutos,
  validarExercicioEntrada,
} from '../../../utils/dieta-validacoes';
import { avisarSucesso } from '../../../utils/dieta-feedback';

/** Atalhos de duração (minutos). */
const ATALHOS_MIN = [15, 30, 45, 60, 90];

function dataValida(c: AbstractControl): ValidationErrors | null {
  if (!c.value) return null;
  const d = deDatetimeLocal(c.value);
  if (!d) return { formato: true };
  return validarExercicioEntrada({ tipo: 'x', segundos: 60, dataRegistro: d }) ? { data: true } : null;
}

/** Formulário de cadastro/edição de exercício. Duração em horas + minutos (salva em segundos). */
@Component({
  selector: 'app-dieta-exercicio-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './dieta-exercicio-form.component.html',
  styleUrl: './dieta-exercicio-form.component.scss',
})
export class DietaExercicioFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly exercicioService = inject(DietaExercicioService);
  private readonly alertaService = inject(AlertaService);

  /** Registro em edição; nulo para novo exercício. */
  readonly registro = input<ExercicioRegistro | null>(null);
  readonly salvo = output<void>();
  readonly cancelado = output<void>();

  readonly tipos = TIPOS_EXERCICIO;
  readonly atalhos = ATALHOS_MIN;
  readonly TIPO_OUTRO = TIPO_OUTRO;
  readonly TIPO_MAX = TIPO_MAX;
  readonly maxData = paraDatetimeLocal(new Date());

  readonly salvando = signal(false);
  readonly erro = signal<string | null>(null);
  readonly tentouSalvar = signal(false);
  readonly edicao = computed(() => !!this.registro());

  readonly form = this.fb.nonNullable.group({
    tipo: ['', Validators.required],
    tipoOutro: ['', Validators.maxLength(TIPO_MAX)],
    horas: ['0'],
    minutos: ['30'],
    dataHora: [paraDatetimeLocal(new Date()), [Validators.required, dataValida]],
  });

  private readonly valores = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  /** Duração atual em segundos, ou null se os campos forem inválidos. */
  readonly segundos = computed(() => {
    const v = this.valores();
    const h = lerInteiro(v.horas);
    const m = lerInteiro(v.minutos);
    return h === null || m === null ? null : horasMinutosParaSegundos(h, m);
  });

  readonly erroDuracao = computed(() => {
    const s = this.segundos();
    if (s === null) return 'Use números inteiros: horas e minutos de 0 a 59.';
    if (s <= 0) return 'Informe uma duração maior que zero.';
    if (s > DURACAO_MAX_SEGUNDOS) return 'A duração não pode passar de 24 horas.';
    return null;
  });

  readonly resumoDuracao = computed(() => {
    const s = this.segundos();
    return s && !this.erroDuracao() ? formatarDuracao(s) : null;
  });

  readonly tipoSelecionado = computed(() => this.valores().tipo ?? '');

  ngOnInit(): void {
    const r = this.registro();
    if (!r) return;
    const { horas, minutos } = segundosParaHorasMinutos(r.tempo);
    const doCatalogo = encontrarTipo(r.tipo_exercicio);
    const textoLivre = (r.tipo_exercicio ?? '').trim();
    this.form.setValue({
      tipo: doCatalogo ? doCatalogo.rotulo : TIPO_OUTRO,
      tipoOutro: doCatalogo || textoLivre === TIPO_OUTRO ? '' : textoLivre,
      horas: String(horas),
      minutos: String(minutos),
      dataHora: paraDatetimeLocal(dataEfetiva(r)),
    });
  }

  escolherTipo(rotulo: string): void {
    this.form.controls.tipo.setValue(rotulo);
    this.form.controls.tipo.markAsTouched();
  }

  aplicarAtalho(min: number): void {
    this.form.patchValue({ horas: String(Math.floor(min / 60)), minutos: String(min % 60) });
  }

  atalhoAtivo(min: number): boolean {
    return this.segundos() === min * 60;
  }

  async salvar(): Promise<void> {
    this.erro.set(null);
    this.tentouSalvar.set(true);
    this.form.markAllAsTouched();
    const segundos = this.segundos();
    if (this.form.invalid || this.erroDuracao() || segundos === null) return;

    const { tipo, tipoOutro, dataHora } = this.form.getRawValue();
    const tipoFinal = tipo === TIPO_OUTRO ? tipoOutro.trim() || TIPO_OUTRO : tipo;
    const dataRegistro = deDatetimeLocal(dataHora)!;
    const entrada = { tipo: tipoFinal, segundos, dataRegistro };
    const r = this.registro();

    this.salvando.set(true);
    try {
      const res = r
        ? await this.exercicioService.atualizar(r.id, entrada)
        : await this.exercicioService.criar(entrada);

      if (!res.ok) {
        this.erro.set(res.erro);
        return;
      }
      avisarSucesso(
        this.alertaService,
        r ? 'Exercício atualizado' : 'Exercício registrado',
        `${tipoFinal} · ${formatarDuracao(segundos)} ${r ? 'salvo' : 'registrado'} com sucesso.`,
        res,
      );
      this.salvo.emit();
    } finally {
      this.salvando.set(false);
    }
  }

  invalido(campo: 'tipo' | 'tipoOutro' | 'dataHora'): boolean {
    const c = this.form.controls[campo];
    return c.invalid && (c.touched || c.dirty);
  }
}
