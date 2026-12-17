import {
  Component,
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
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AlertaService } from '@app/core/services/alerta.service';
import { ManutencaoDetalhada, TipoServico, Veiculo } from '@app/shared/models/veiculo';
import { VeiculosService } from '../../services/veiculos.service';
import { formatarReais } from '../../utils/veiculos-inicio';
import {
  MarcoOdometro,
  formatarDataBR,
  formatarKm,
  hojeISO,
  semORegistro,
  ultimoRegistro,
  validarRegistro,
} from '../../utils/veiculos-validacao';

interface ServicoSelecionado {
  id: number;
  nome: string;
  valor: number | null;
}

/** Formulário de manutenção (novo ou edição): serviços com valor, km, data e oficina. */
@Component({
  selector: 'app-manutencao-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './manutencao-form.component.html',
  styleUrl: './manutencao-form.component.css',
})
export class ManutencaoFormComponent implements OnInit, OnChanges {
  @Input() veiculo: Veiculo | null = null;
  @Input() aberto = false;
  /** Preenchido = modo edição. */
  @Input() manutencao: ManutencaoDetalhada | null = null;
  @Output() salvo = new EventEmitter<void>();
  @Output() cancelado = new EventEmitter<void>();

  private readonly fb = inject(FormBuilder);
  private readonly veiculosService = inject(VeiculosService);
  private readonly alertaService = inject(AlertaService);

  /** Dicionário em memória — sem reconsulta se o painel já carregou. */
  readonly tipos = this.veiculosService.tiposServico;
  readonly selecionados = signal<ServicoSelecionado[]>([]);
  readonly salvando = signal(false);
  readonly marcos = signal<MarcoOdometro[] | null>(null);
  readonly hoje = hojeISO();
  readonly reais = formatarReais;

  readonly totalServicos = computed(() => this.selecionados().reduce((s, i) => s + (Number(i.valor) || 0), 0));
  readonly dicaKm = computed(() => {
    const ultimo = ultimoRegistro(this.marcosSemEste(this.marcos() ?? []));
    if (ultimo) return `Último registro: ${formatarKm(ultimo.odometro)} em ${formatarDataBR(ultimo.data)}`;
    const base = Number(this.veiculo?.odometro_base || 0);
    return base > 0 ? `Km do cadastro: ${formatarKm(base)}` : '';
  });

  readonly form = this.fb.nonNullable.group({
    odometro: [null as number | null, [Validators.required, Validators.min(1)]],
    data: [hojeISO(), Validators.required],
    oficina: [''],
    observacoes: [''],
  });

  get editando(): boolean {
    return !!this.manutencao;
  }

  async ngOnInit(): Promise<void> {
    await this.veiculosService.carregarTiposServico();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['aberto'] || changes['veiculo'] || changes['manutencao']) && this.aberto) {
      this.resetar();
    }
  }

  resetar(): void {
    const m = this.manutencao;
    this.marcos.set(null);
    if (this.veiculo?.id) {
      const id = this.veiculo.id;
      void this.veiculosService.carregarMarcosOdometro(id).then((lista) => {
        if (this.veiculo?.id === id) this.marcos.set(lista);
      });
    }
    this.selecionados.set(
      (m?.servicos ?? []).map((s) => ({
        id: s.id_tipo_servico,
        nome: s.tipo_servico?.nome || 'Serviço',
        valor: s.valor_servico,
      })),
    );
    // Km em branco de propósito (antes vinha o atual e entrava repetido).
    this.form.reset({
      odometro: m?.odometro ?? null,
      data: m?.data ?? hojeISO(),
      oficina: m?.oficina ?? '',
      observacoes: m?.observacoes ?? '',
    });
  }

  estaSelecionado(tipo: TipoServico): boolean {
    return this.selecionados().some((s) => s.id === tipo.id);
  }

  toggleServico(tipo: TipoServico): void {
    if (this.estaSelecionado(tipo)) {
      this.selecionados.update((lista) => lista.filter((s) => s.id !== tipo.id));
      return;
    }
    this.selecionados.update((lista) => [...lista, { id: tipo.id, nome: tipo.nome, valor: null }]);
  }

  atualizarValorServico(id: number, valor: string): void {
    const numero = valor === '' ? null : Number(valor);
    this.selecionados.update((lista) => lista.map((s) => (s.id === id ? { ...s, valor: numero } : s)));
  }

  async salvar(): Promise<void> {
    if (!this.veiculo) {
      this.alertaService.info('Veículo', 'Selecione um veículo primeiro.');
      return;
    }
    if (!this.selecionados().length) {
      this.alertaService.info('Serviços', 'Escolha pelo menos um serviço.');
      return;
    }
    if (this.totalServicos() <= 0) {
      this.alertaService.info('Valor', 'Informe o valor de pelo menos um serviço.');
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.alertaService.info('Faltam dados', 'Preencha o km do painel e a data.');
      return;
    }

    const raw = this.form.getRawValue();
    const odometro = Number(raw.odometro);
    if (!(await this.conferir(raw.data, odometro))) return;

    const payload = {
      id_veiculo: this.veiculo.id,
      data: raw.data,
      odometro,
      valor_total: this.totalServicos(),
      oficina: raw.oficina?.trim() || null,
      observacoes: raw.observacoes?.trim() || null,
      servicos: this.selecionados().map((s) => ({ id_tipo_servico: s.id, valor_servico: Number(s.valor) || 0 })),
    };

    this.salvando.set(true);
    try {
      if (this.manutencao) {
        const ok = await this.veiculosService.atualizarManutencao(this.manutencao.id, payload, this.manutencao);
        if (!ok) {
          this.alertaService.erro('Erro', 'Não foi possível salvar a alteração. Tente de novo.');
          return;
        }
        this.alertaService.sucesso('Pronto', 'Manutenção atualizada!');
      } else {
        const { ok } = await this.veiculosService.registrarManutencaoOtimista(payload);
        if (!ok) {
          this.alertaService.erro('Erro', 'Não foi possível salvar a manutenção.');
          return;
        }
        this.alertaService.sucesso('Pronto', 'Manutenção registrada!');
      }
      this.salvo.emit();
    } finally {
      this.salvando.set(false);
    }
  }

  cancelar(): void {
    this.cancelado.emit();
  }

  /** Valida data/km. Erro bloqueia; aviso pede confirmação. */
  private async conferir(data: string, odometro: number): Promise<boolean> {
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

    const { erros, avisos } = validarRegistro({ tipo: 'manutencao', data, odometro }, this.marcosSemEste(marcos), hojeISO());
    if (erros.length) {
      this.alertaService.info('Confira a manutenção', erros[0]);
      return false;
    }
    if (!avisos.length) return true;
    return new Promise((resolve) =>
      this.alertaService.confirmar('Confira antes de salvar', `${avisos.join(' ')} Salvar mesmo assim?`, resolve),
    );
  }

  private marcosSemEste(marcos: readonly MarcoOdometro[]): MarcoOdometro[] {
    return semORegistro(marcos, 'manutencao', this.manutencao?.id);
  }
}
