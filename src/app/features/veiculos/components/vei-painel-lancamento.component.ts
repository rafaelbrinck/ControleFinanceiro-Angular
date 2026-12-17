import { Component, computed, inject, model, output, signal } from '@angular/core';
import { AlertaService } from '@app/core/services/alerta.service';
import { Abastecimento, EventoTimeline, ManutencaoDetalhada } from '@app/shared/models/veiculo';
import { VeiculosService } from '../services/veiculos.service';
import { formatarReais } from '../utils/veiculos-inicio';
import { formatarDataBR, formatarKm } from '../utils/veiculos-validacao';
import { AbastecimentoFormComponent } from './abastecimento-form/abastecimento-form.component';
import { ManutencaoFormComponent } from './manutencao-form/manutencao-form.component';
import { VeiSheetComponent } from './vei-sheet.component';

export type PainelLancamento =
  | { modo: 'registrar' }
  | { modo: 'abastecimento'; item: Abastecimento | null }
  | { modo: 'manutencao'; item: ManutencaoDetalhada | null }
  | { modo: 'detalhe'; evento: EventoTimeline };

/** Título do lançamento: "Tanque cheio", "Abastecimento" ou "Manutenção". */
export function tituloLancamento(e: EventoTimeline): string {
  if (e.tipo === 'manutencao') return 'Manutenção';
  return (e.raw as Abastecimento).completou_tanque ? 'Tanque cheio' : 'Abastecimento';
}

/**
 * Painel de lançamento usado no Início e no Histórico: escolher o tipo,
 * formulários (novo/editar) e detalhes com Editar/Excluir.
 * Abra com `[(painel)]`; `alterado` avisa quando algo foi salvo ou excluído.
 */
@Component({
  selector: 'app-vei-painel-lancamento',
  standalone: true,
  imports: [VeiSheetComponent, AbastecimentoFormComponent, ManutencaoFormComponent],
  template: `
    @if (painel(); as p) {
      <app-vei-sheet [titulo]="titulo()" (fechar)="fechar()">
        @switch (p.modo) {
          @case ('registrar') {
            <div class="escolhas">
              <button type="button" class="escolha" (click)="novo('abastecimento')">
                <span class="icone" aria-hidden="true"><i class="bi bi-fuel-pump-fill"></i></span>
                <span class="flex-grow-1 text-start">
                  <span class="d-block fw-bold text-dark">Abastecimento</span>
                  <small class="text-muted">Quanto pagou, preço e km</small>
                </span>
                <i class="bi bi-chevron-right text-muted" aria-hidden="true"></i>
              </button>
              <button type="button" class="escolha" (click)="novo('manutencao')">
                <span class="icone icone--man" aria-hidden="true"><i class="bi bi-wrench-adjustable"></i></span>
                <span class="flex-grow-1 text-start">
                  <span class="d-block fw-bold text-dark">Manutenção</span>
                  <small class="text-muted">Óleo, pneu, revisão…</small>
                </span>
                <i class="bi bi-chevron-right text-muted" aria-hidden="true"></i>
              </button>
            </div>
          }
          @case ('abastecimento') {
            <app-abastecimento-form [veiculo]="veiculo()" [aberto]="true" [abastecimento]="$any(p).item" (salvo)="aoSalvar()" (cancelado)="fechar()" />
          }
          @case ('manutencao') {
            <app-manutencao-form [veiculo]="veiculo()" [aberto]="true" [manutencao]="$any(p).item" (salvo)="aoSalvar()" (cancelado)="fechar()" />
          }
          @default {
            @if ($any(p).evento; as e) {
              <p class="valor-grande mb-1">{{ reais(e.valor_total) }}</p>
              <p class="mb-3"><span class="etiqueta" [class.etiqueta--man]="e.tipo === 'manutencao'">{{ tituloDe(e) }}</span></p>
              <dl class="dados mb-3">
                <dt>Data</dt><dd>{{ dataBR(e.data) }}</dd>
                <dt>Km</dt><dd>{{ km(e.odometro) }}</dd>
                @if (e.tipo === 'abastecimento') {
                  <dt>Litros</dt><dd>{{ litros(abs(e).litros) }}</dd>
                  <dt>Preço</dt><dd>{{ precoLitro(abs(e).valor_litro) }}</dd>
                  <dt>Tanque</dt><dd>{{ abs(e).completou_tanque ? 'Completou' : 'Não completou' }}</dd>
                  @if (abs(e).posto_combustivel) {
                    <dt>Posto</dt><dd>{{ abs(e).posto_combustivel }}</dd>
                  }
                } @else {
                  <dt>Serviços</dt>
                  <dd>
                    @for (s of man(e).servicos ?? []; track s.id_tipo_servico) {
                      <span class="d-flex justify-content-between gap-2"><span>{{ s.tipo_servico?.nome || 'Serviço' }}</span><span>{{ reais(s.valor_servico) }}</span></span>
                    }
                  </dd>
                  @if (man(e).oficina) {
                    <dt>Oficina</dt><dd>{{ man(e).oficina }}</dd>
                  }
                  @if (man(e).observacoes) {
                    <dt>Obs.</dt><dd>{{ man(e).observacoes }}</dd>
                  }
                }
              </dl>
              <div class="d-flex flex-column gap-2">
                <button type="button" class="btn btn-light rounded-pill fw-semibold acao" (click)="editar(e)">
                  <i class="bi bi-pencil me-1" aria-hidden="true"></i> Editar
                </button>
                <button type="button" class="btn btn-link text-danger fw-semibold text-decoration-none acao" (click)="excluir(e)" [disabled]="excluindo()">Excluir lançamento</button>
              </div>
            }
          }
        }
      </app-vei-sheet>
    }
  `,
  styles: `
    .acao { min-height: 48px; }
    .escolhas { display: flex; flex-direction: column; gap: 0.5rem; }
    .escolha {
      display: flex; align-items: center; gap: 0.9rem; min-height: 72px; padding: 0 1rem;
      border: 1px solid #e2e8f0; border-radius: 1rem; background: #fff;
    }
    .icone {
      display: grid; flex: none; place-items: center; width: 40px; height: 40px; border-radius: 0.8rem;
      background: var(--vei-accent-soft, #e0f2fe); color: var(--vei-accent, #0284c7);
    }
    .icone--man { background: #fef3c7; color: #b45309; }
    .valor-grande { font-size: 1.9rem; font-weight: 800; }
    .etiqueta {
      display: inline-block; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700;
      background: var(--vei-accent-soft, #e0f2fe); color: var(--vei-accent-strong, #0369a1);
    }
    .etiqueta--man { background: #fef3c7; color: #92400e; }
    .dados { display: grid; grid-template-columns: auto 1fr; gap: 0.4rem 1rem; margin: 0; }
    .dados dt { font-weight: 600; color: #64748b; }
    .dados dd { margin: 0; }
  `,
})
export class VeiPainelLancamentoComponent {
  private readonly servico = inject(VeiculosService);
  private readonly alerta = inject(AlertaService);

  readonly painel = model<PainelLancamento | null>(null);
  readonly alterado = output<void>();

  readonly veiculo = this.servico.veiculoAtivo;
  readonly excluindo = signal(false);
  readonly reais = formatarReais;
  readonly km = formatarKm;
  readonly dataBR = formatarDataBR;
  readonly tituloDe = tituloLancamento;

  readonly titulo = computed(() => {
    const p = this.painel();
    if (!p) return '';
    switch (p.modo) {
      case 'registrar':
        return 'Registrar';
      case 'abastecimento':
        return p.item ? 'Editar abastecimento' : 'Abastecimento';
      case 'manutencao':
        return p.item ? 'Editar manutenção' : 'Manutenção';
      default:
        return p.evento.tipo === 'abastecimento' ? 'Abastecimento' : 'Manutenção';
    }
  });

  fechar(): void {
    this.painel.set(null);
  }

  novo(tipo: 'abastecimento' | 'manutencao'): void {
    this.painel.set(tipo === 'abastecimento' ? { modo: tipo, item: null } : { modo: tipo, item: null });
  }

  editar(e: EventoTimeline): void {
    if (e.refId < 0) {
      this.alerta.info('Aguarde', 'Este lançamento ainda está sendo salvo. Tente de novo em instantes.');
      return;
    }
    this.painel.set(
      e.tipo === 'abastecimento'
        ? { modo: 'abastecimento', item: e.raw as Abastecimento }
        : { modo: 'manutencao', item: e.raw as ManutencaoDetalhada },
    );
  }

  aoSalvar(): void {
    this.fechar();
    this.alterado.emit();
  }

  excluir(e: EventoTimeline): void {
    this.alerta.confirmar('Excluir lançamento', `Excluir ${tituloLancamento(e).toLowerCase()} de ${formatarDataBR(e.data)}?`, async (ok) => {
      if (!ok) return;
      this.excluindo.set(true);
      try {
        const sucesso =
          e.tipo === 'abastecimento'
            ? await this.servico.deletarAbastecimento(e.refId, e.raw as Abastecimento)
            : await this.servico.deletarManutencao(e.refId, e.raw as ManutencaoDetalhada);
        if (!sucesso) {
          this.alerta.erro('Erro', 'Não foi possível excluir. Tente de novo.');
          return;
        }
        this.alerta.sucesso('Excluído', 'Lançamento removido.');
        this.aoSalvar();
      } finally {
        this.excluindo.set(false);
      }
    });
  }

  abs(e: EventoTimeline): Abastecimento {
    return e.raw as Abastecimento;
  }

  man(e: EventoTimeline): ManutencaoDetalhada {
    return e.raw as ManutencaoDetalhada;
  }

  litros(v: number): string {
    return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} L`;
  }

  precoLitro(v: number): string {
    return `${v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 3 })}/L`;
  }
}
