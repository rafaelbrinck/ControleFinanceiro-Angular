import { DecimalPipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AlertaService } from '@app/core/services/alerta.service';
import { Abastecimento, Veiculo } from '@app/shared/models/veiculo';
import { VeiculosService } from '../../services/veiculos.service';
import {
  MarcoOdometro,
  formatarDataBR,
  formatarKm,
  hojeISO,
  semORegistro,
  ultimoRegistro,
  validarRegistro,
} from '../../utils/veiculos-validacao';

/**
 * Formulário de abastecimento (novo ou edição). Ordem pensada para a bomba:
 * quanto pagou → preço por litro → km do painel → tanque cheio?
 */
@Component({
  selector: 'app-abastecimento-form',
  standalone: true,
  imports: [ReactiveFormsModule, DecimalPipe],
  templateUrl: './abastecimento-form.component.html',
  styleUrl: './abastecimento-form.component.css',
})
export class AbastecimentoFormComponent implements OnInit, OnChanges {
  @Input() veiculo: Veiculo | null = null;
  @Input() aberto = false;
  /** Preenchido = modo edição. */
  @Input() abastecimento: Abastecimento | null = null;
  @Output() salvo = new EventEmitter<void>();
  @Output() cancelado = new EventEmitter<void>();

  private readonly fb = inject(FormBuilder);
  private readonly veiculosService = inject(VeiculosService);
  private readonly alertaService = inject(AlertaService);
  private readonly destroyRef = inject(DestroyRef);

  readonly salvando = signal(false);
  readonly usandoPrecoAnterior = signal(false);
  readonly litros = signal(0);
  /** Data e km de tudo que já foi lançado (null = não deu para ler). */
  readonly marcos = signal<MarcoOdometro[] | null>(null);
  readonly hoje = hojeISO();
  /** "Último registro: 34.438 km em 10/12/2026" para ajudar a digitar o km. */
  readonly dicaKm = computed(() => {
    const ultimo = ultimoRegistro(this.marcosSemEste(this.marcos() ?? []));
    if (ultimo) return `Último registro: ${formatarKm(ultimo.odometro)} em ${formatarDataBR(ultimo.data)}`;
    const base = Number(this.veiculo?.odometro_base || 0);
    return base > 0 ? `Km do cadastro: ${formatarKm(base)}` : '';
  });

  readonly form = this.fb.nonNullable.group({
    valor_total: [null as number | null, [Validators.required, Validators.min(0.01)]],
    valor_litro: [null as number | null, [Validators.required, Validators.min(0.01)]],
    odometro: [null as number | null, [Validators.required, Validators.min(1)]],
    completou_tanque: [true],
    data: [hojeISO(), Validators.required],
    posto_combustivel: [''],
  });

  get editando(): boolean {
    return !!this.abastecimento;
  }

  ngOnInit(): void {
    this.form.controls.valor_total.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.recalcularLitros());
    this.form.controls.valor_litro.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.usandoPrecoAnterior.set(false);
      this.recalcularLitros();
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['aberto'] || changes['veiculo'] || changes['abastecimento']) && this.aberto) {
      void this.resetar();
    }
  }

  async resetar(): Promise<void> {
    this.marcos.set(null);
    const a = this.abastecimento;
    if (a) {
      this.form.reset({
        valor_total: a.valor_total,
        valor_litro: a.valor_litro,
        odometro: a.odometro,
        completou_tanque: a.completou_tanque,
        data: a.data,
        posto_combustivel: a.posto_combustivel ?? '',
      });
      this.usandoPrecoAnterior.set(false);
      this.recalcularLitros();
      if (this.veiculo?.id) this.marcos.set(await this.veiculosService.carregarMarcosOdometro(this.veiculo.id));
      return;
    }

    // Km em branco de propósito: vir preenchido com o atual fazia registros
    // entrarem com km repetido sem a pessoa perceber.
    let preco: number | null = null;
    if (this.veiculo?.id) {
      const [ultimoPreco, marcos] = await Promise.all([
        this.veiculosService.buscarUltimoValorLitro(this.veiculo.id),
        this.veiculosService.carregarMarcosOdometro(this.veiculo.id),
      ]);
      preco = ultimoPreco;
      this.marcos.set(marcos);
    }
    this.form.reset({
      valor_total: null,
      valor_litro: preco,
      odometro: null,
      completou_tanque: true,
      data: hojeISO(),
      posto_combustivel: '',
    });
    this.usandoPrecoAnterior.set(preco != null && preco > 0);
    this.litros.set(0);
  }

  async salvar(): Promise<void> {
    if (!this.veiculo) {
      this.alertaService.info('Veículo', 'Selecione um veículo primeiro.');
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.alertaService.info('Faltam dados', 'Preencha quanto pagou, o preço por litro e o km do painel.');
      return;
    }

    const raw = this.form.getRawValue();
    const odometro = Number(raw.odometro);
    const litros = this.calcularLitros();
    if (litros <= 0) {
      this.alertaService.info('Litros', 'Informe quanto pagou e o preço por litro para calcular os litros.');
      return;
    }
    if (!(await this.conferir(raw.data, odometro, Number(raw.valor_litro)))) return;

    const payload = {
      id_veiculo: this.veiculo.id,
      data: raw.data,
      odometro,
      valor_total: Number(raw.valor_total),
      valor_litro: Number(raw.valor_litro),
      litros: Number(litros.toFixed(3)),
      completou_tanque: !!raw.completou_tanque,
      posto_combustivel: raw.posto_combustivel?.trim() || null,
    };

    this.salvando.set(true);
    try {
      if (this.abastecimento) {
        const ok = await this.veiculosService.atualizarAbastecimento(this.abastecimento.id, payload, this.abastecimento);
        if (!ok) {
          this.alertaService.erro('Erro', 'Não foi possível salvar a alteração. Tente de novo.');
          return;
        }
        this.alertaService.sucesso('Pronto', 'Abastecimento atualizado!');
      } else {
        const { ok } = await this.veiculosService.registrarAbastecimentoOtimista(payload);
        if (!ok) {
          this.alertaService.erro('Erro', 'Não foi possível salvar o abastecimento.');
          return;
        }
        this.alertaService.sucesso('Pronto', 'Abastecimento registrado!');
      }
      this.salvo.emit();
    } finally {
      this.salvando.set(false);
    }
  }

  cancelar(): void {
    this.cancelado.emit();
  }

  /** Valida data/km/preço. Erro bloqueia; aviso pede confirmação. */
  private async conferir(data: string, odometro: number, valorLitro: number): Promise<boolean> {
    let marcos = this.marcos();
    if (!marcos && this.veiculo) {
      marcos = await this.veiculosService.carregarMarcosOdometro(this.veiculo.id);
      this.marcos.set(marcos);
    }
    if (!marcos) {
      // Sem histórico (sem internet?): regra antiga, km não pode ser menor que o atual.
      const base = Number(this.veiculo?.odometro_base || 0);
      marcos = !this.editando && base > 0 ? [{ data: '0001-01-01', odometro: base, tipo: 'manutencao' }] : [];
    }

    const { erros, avisos } = validarRegistro(
      { tipo: 'abastecimento', data, odometro, valorLitro },
      this.marcosSemEste(marcos),
      hojeISO(),
    );
    if (erros.length) {
      this.alertaService.info('Confira o abastecimento', erros[0]);
      return false;
    }
    if (!avisos.length) return true;
    return new Promise((resolve) =>
      this.alertaService.confirmar('Confira antes de salvar', `${avisos.join(' ')} Salvar mesmo assim?`, resolve),
    );
  }

  private marcosSemEste(marcos: readonly MarcoOdometro[]): MarcoOdometro[] {
    return semORegistro(marcos, 'abastecimento', this.abastecimento?.id);
  }

  private recalcularLitros(): void {
    this.litros.set(this.calcularLitros());
  }

  private calcularLitros(): number {
    const total = Number(this.form.controls.valor_total.value) || 0;
    const valorLitro = Number(this.form.controls.valor_litro.value) || 0;
    return valorLitro > 0 ? total / valorLitro : 0;
  }
}
