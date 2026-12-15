import { Component, computed, input, output, signal } from '@angular/core';
import { PesoRegistro } from '@app/shared/models/dieta';
import { dataEfetiva, formatarPeso } from '../../../utils/dieta-datas';

const PAGINA = 15;
const fmtData = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const fmtHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

interface ItemHistorico {
  registro: PesoRegistro;
  data: string;
  hora: string;
  peso: string;
  /** Diferença para a pesagem anterior (cronológica). */
  variacao: number | null;
  /** Registro sem data_registro: exibido pela data de criação (created_at). */
  semDataMedicao: boolean;
}

/** Lista de pesagens em cards (sem tabela, para caber no celular). */
@Component({
  selector: 'app-dieta-peso-historico',
  standalone: true,
  template: `
    <ul class="list-unstyled mb-0 d-flex flex-column gap-2">
      @for (item of visiveis(); track item.registro.id) {
        <li class="item d-flex align-items-center gap-3">
          <div class="flex-grow-1 min-w-0">
            <p class="mb-0 fw-bold text-dark peso">{{ item.peso }} <span class="unidade">kg</span></p>
            <p class="mb-0 small text-muted text-truncate">{{ item.data }} · {{ item.hora }}</p>
            @if (item.semDataMedicao) {
              <p class="mb-0 aviso" title="Registro antigo sem data de medição. Edite para confirmar a data.">
                <i class="bi bi-info-circle me-1" aria-hidden="true"></i>Data do cadastro
              </p>
            }
          </div>
          @if (item.variacao !== null) {
            <span class="variacao" [class.variacao--zero]="item.variacao === 0">
              {{ textoVariacao(item.variacao) }}
            </span>
          }
          <div class="d-flex gap-1 flex-shrink-0">
            <button type="button" class="btn btn-light acao" (click)="editar.emit(item.registro)"
                    [attr.aria-label]="'Editar pesagem de ' + item.data">
              <i class="bi bi-pencil" aria-hidden="true"></i>
            </button>
            <button type="button" class="btn btn-light acao acao--excluir" (click)="excluir.emit(item.registro)"
                    [disabled]="excluindoId() === item.registro.id"
                    [attr.aria-label]="'Excluir pesagem de ' + item.data">
              @if (excluindoId() === item.registro.id) {
                <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
              } @else {
                <i class="bi bi-trash3" aria-hidden="true"></i>
              }
            </button>
          </div>
        </li>
      }
    </ul>
    @if (itens().length > limite()) {
      <button type="button" class="btn btn-light w-100 rounded-pill fw-semibold mt-3 mais" (click)="limite.set(limite() + PAGINA)">
        Mostrar mais ({{ itens().length - limite() }} restantes)
      </button>
    }
  `,
  styles: `
    .min-w-0 { min-width: 0; }
    .item { padding: 0.75rem 0.85rem; border-radius: 1rem; background: #f8fafc; }
    .peso { font-size: 1.15rem; }
    .unidade { font-size: 0.8rem; font-weight: 600; color: #64748b; }
    .variacao {
      font-size: 0.75rem; font-weight: 700; white-space: nowrap;
      padding: 0.15rem 0.5rem; border-radius: 999px;
      background: #e0f2fe; color: #0369a1;
    }
    .aviso { font-size: 0.72rem; font-weight: 600; color: #b45309; }
    .variacao--zero { background: #f1f5f9; color: #64748b; }
    .acao {
      width: 40px; height: 40px; padding: 0; border-radius: 0.75rem;
      display: inline-flex; align-items: center; justify-content: center;
      background: #fff; color: #475569;
    }
    .acao--excluir:hover { color: #dc2626; }
    .mais { min-height: 44px; }
  `,
})
export class DietaPesoHistoricoComponent {
  /** Pesagens do mais recente para o mais antigo. */
  readonly registros = input.required<PesoRegistro[]>();
  readonly excluindoId = input<number | null>(null);
  readonly editar = output<PesoRegistro>();
  readonly excluir = output<PesoRegistro>();

  protected readonly PAGINA = PAGINA;
  protected readonly limite = signal(PAGINA);

  protected readonly itens = computed<ItemHistorico[]>(() => {
    const regs = this.registros();
    return regs.map((r, i) => {
      const d = dataEfetiva(r);
      const anterior = regs[i + 1];
      return {
        registro: r,
        data: fmtData.format(d),
        hora: fmtHora.format(d),
        peso: formatarPeso(r.peso),
        variacao: anterior ? Math.round((r.peso - anterior.peso) * 100) / 100 : null,
        semDataMedicao: !r.data_registro,
      };
    });
  });

  protected readonly visiveis = computed(() => this.itens().slice(0, this.limite()));

  protected textoVariacao(v: number): string {
    if (v === 0) return '= 0 kg';
    return `${v > 0 ? '+' : '−'}${formatarPeso(Math.abs(v))} kg`;
  }
}
