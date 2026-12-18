import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AlertaService } from '@app/core/services/alerta.service';
import { JornadaService } from '@app/core/services/jornada.service';
import { Jornada, TipoJornada } from '@app/shared/models/jornada';
import { JornadaPontoManualComponent } from '../../components/jornada-ponto-manual.component';
import {
  Periodo,
  diaLocal,
  formatarDuracao,
  formatarHora,
  minutosDoDia,
  montarPeriodos,
  pausasDoDia,
  proximoTipo,
  resumoDoMes,
  rotuloDia,
  semanaDoDia,
  somarDias,
  tipoSugerido,
} from '../../utils/jornada-calculo';

/** Ponto do dia: bater entrada/saída, semana, mês e trechos do dia. */
@Component({
  selector: 'app-jornada',
  standalone: true,
  imports: [JornadaPontoManualComponent],
  templateUrl: './jornada.component.html',
  styleUrl: './jornada.component.css',
})
export class JornadaComponent implements OnInit {
  private readonly servico = inject(JornadaService);
  private readonly alerta = inject(AlertaService);
  private readonly destroyRef = inject(DestroyRef);

  readonly registros = signal<Jornada[]>([]);
  readonly carregado = signal(false);
  readonly falhou = this.servico.falhouCarga;
  readonly salvando = signal(false);
  /** Relógio da tela (atualiza a cada 30 s para o tempo em andamento). */
  readonly agora = signal(new Date());
  readonly diaSelecionado = signal(diaLocal(new Date()));
  /** Formulário de ponto esquecido aberto (dia e tipo sugeridos). */
  readonly manual = signal<{ dia: string; tipo: TipoJornada } | null>(null);

  readonly duracao = formatarDuracao;
  readonly hora = formatarHora;

  readonly hoje = computed(() => diaLocal(this.agora()));
  readonly periodos = computed(() => montarPeriodos(this.registros(), this.agora()));
  readonly proximo = computed(() => proximoTipo(this.periodos()));
  readonly emAndamento = computed(() => this.periodos().find((p) => p.emAndamento) ?? null);
  readonly minutosHoje = computed(() => minutosDoDia(this.periodos(), this.hoje()));

  /** Entrada esquecida mais recente (sem saída, de outro dia). */
  readonly esquecida = computed(() => [...this.periodos()].reverse().find((p) => p.semSaida) ?? null);

  readonly semana = computed(() => {
    const dias = semanaDoDia(this.periodos(), this.diaSelecionado());
    const max = Math.max(...dias.map((d) => d.minutos), 480);
    return dias.map((d) => ({ ...d, altura: d.minutos ? Math.max(6, Math.round((d.minutos / max) * 100)) : 0 }));
  });
  readonly minutosSemana = computed(() => this.semana().reduce((s, d) => s + d.minutos, 0));
  readonly mes = computed(() => resumoDoMes(this.periodos(), this.diaSelecionado()));

  readonly doDia = computed(() => this.periodos().filter((p) => p.dia === this.diaSelecionado()));
  readonly pausas = computed(() => pausasDoDia(this.periodos(), this.diaSelecionado()));
  readonly minutosDia = computed(() => minutosDoDia(this.periodos(), this.diaSelecionado()));
  readonly rotuloSelecionado = computed(() => rotuloDia(this.diaSelecionado(), this.hoje()));
  readonly ehSemanaAtual = computed(() => this.semana().some((d) => d.dia === this.hoje()));

  async ngOnInit(): Promise<void> {
    this.servico.registros$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((r) => this.registros.set(r));
    const relogio = setInterval(() => this.agora.set(new Date()), 30_000);
    this.destroyRef.onDestroy(() => clearInterval(relogio));
    await this.carregar();
  }

  async carregar(): Promise<void> {
    await this.servico.carregarRegistros(true);
    this.carregado.set(true);
  }

  rotulo(dia: string): string {
    return rotuloDia(dia, this.hoje());
  }

  escolherDia(dia: string): void {
    if (dia > this.hoje()) return;
    this.diaSelecionado.set(dia);
  }

  mudarSemana(delta: number): void {
    const alvo = somarDias(this.diaSelecionado(), delta * 7);
    this.diaSelecionado.set(alvo > this.hoje() ? this.hoje() : alvo);
  }

  irParaHoje(): void {
    this.diaSelecionado.set(this.hoje());
  }

  async baterPonto(): Promise<void> {
    if (this.salvando()) return;
    const tipo = this.proximo();
    this.salvando.set(true);
    try {
      const ok = await this.servico.registrarPonto(tipo);
      if (!ok) {
        this.alerta.erro('Erro', 'Não foi possível registrar o ponto. Confira a internet e tente de novo.');
        return;
      }
      this.agora.set(new Date());
      this.diaSelecionado.set(this.hoje());
      this.alerta.sucesso(tipo === 'Entrada' ? 'Bom trabalho!' : 'Até a próxima!', `${tipo === 'Entrada' ? 'Entrada' : 'Saída'} às ${formatarHora(new Date())}.`);
    } finally {
      this.salvando.set(false);
    }
  }

  /** Exclui o trecho inteiro (entrada e, se houver, a saída). */
  excluir(p: Periodo): void {
    const texto = p.saida
      ? `Excluir o trecho de ${formatarHora(p.entrada)} às ${formatarHora(p.saida)}? A entrada e a saída serão apagadas.`
      : `Excluir a entrada de ${formatarHora(p.entrada)} (${this.rotulo(p.dia).toLowerCase()})?`;
    this.alerta.confirmar('Excluir ponto', texto, async (ok) => {
      if (!ok) return;
      const ids = [p.idSaida, p.idEntrada].filter((id): id is string => !!id);
      let tudoCerto = true;
      for (const id of ids) tudoCerto = (await this.servico.deletar(id)) && tudoCerto;
      if (tudoCerto) this.alerta.sucesso('Excluído', 'Ponto removido.');
      else this.alerta.erro('Erro', 'Não foi possível excluir tudo. Confira a lista e tente de novo.');
    });
  }

  /** Aviso de entrada sem saída: abre o dia já com "Saída" escolhida. */
  verEsquecida(p: Periodo): void {
    this.diaSelecionado.set(p.dia);
    this.manual.set({ dia: p.dia, tipo: 'Saida' });
  }

  abrirManual(): void {
    const dia = this.diaSelecionado();
    this.manual.set({ dia, tipo: tipoSugerido(this.periodos(), dia) });
  }
}
