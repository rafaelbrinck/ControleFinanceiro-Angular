import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AlertaService } from '@app/core/services/alerta.service';
import { Veiculo } from '@app/shared/models/veiculo';
import { VeiculosService } from '../../services/veiculos.service';
import { TIPOS_VEICULO, FormVeiculo, formDoVeiculo, payloadDoVeiculo, validarVeiculo } from '../../utils/veiculos-cadastro';
import { maiorOdometro } from '../../utils/veiculos-validacao';

/** Cadastro e edição de veículo (nome, tipo, dados opcionais e km atual). */
@Component({
  selector: 'app-veiculo-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './veiculo-form.component.html',
  styleUrl: './veiculo-form.component.css',
})
export class VeiculoFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly servico = inject(VeiculosService);
  private readonly alerta = inject(AlertaService);

  /** Null = cadastrar um novo. */
  readonly veiculo = input<Veiculo | null>(null);
  readonly salvo = output<Veiculo>();
  readonly cancelado = output<void>();

  readonly tipos = TIPOS_VEICULO;
  readonly salvando = signal(false);
  readonly erros = signal<string[]>([]);
  /** Maior km já lançado (null = sem lançamentos ou ainda lendo). */
  readonly maiorKm = signal<number | null>(null);

  readonly form = this.fb.nonNullable.group({
    nome: '',
    tipo: 'carro',
    marca: '',
    modelo: '',
    placa: '',
    ano: this.fb.control<number | null>(null),
    odometro_base: this.fb.control<number | null>(null),
  });

  async ngOnInit(): Promise<void> {
    const v = this.veiculo();
    this.form.reset(formDoVeiculo(v));
    if (!v) return;
    const marcos = await this.servico.carregarMarcosOdometro(v.id);
    // Sem conseguir ler o histórico, não deixa baixar o km que já está salvo.
    this.maiorKm.set(marcos ? maiorOdometro(marcos) : Number(v.odometro_base ?? 0));
  }

  escolherTipo(tipo: string): void {
    this.form.controls.tipo.setValue(tipo);
  }

  async salvar(): Promise<void> {
    if (this.salvando()) return;
    const f = this.form.getRawValue() as FormVeiculo;
    const erros = validarVeiculo(f, this.maiorKm());
    this.erros.set(erros);
    if (erros.length) return;

    this.salvando.set(true);
    try {
      const payload = payloadDoVeiculo(f);
      const atual = this.veiculo();
      if (atual) {
        const ok = await this.servico.atualizarVeiculo(atual.id, payload);
        if (!ok) {
          this.alerta.erro('Erro', 'Não foi possível salvar o veículo. Tente de novo.');
          return;
        }
        this.alerta.sucesso('Pronto', 'Veículo atualizado.');
        this.salvo.emit({ ...atual, ...payload });
      } else {
        const criado = await this.servico.criarVeiculo(payload);
        if (!criado) {
          this.alerta.erro('Erro', 'Não foi possível cadastrar o veículo. Tente de novo.');
          return;
        }
        this.alerta.sucesso('Pronto', 'Veículo cadastrado!');
        this.salvo.emit(criado);
      }
    } finally {
      this.salvando.set(false);
    }
  }
}
