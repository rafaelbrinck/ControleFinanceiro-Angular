import { Component, computed, input, output, signal } from '@angular/core';
import { ExercicioRegistro } from '@app/shared/models/dieta';
import { chaveDiaLocal, dataEfetiva, formatarDataRelativa, formatarDuracao } from '../../../utils/dieta-datas';
import { iconeTipo } from '../../../utils/dieta-tipos-exercicio';

const PAGINA = 15;
const fmtDia = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' });
const fmtHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

interface Item {
  registro: ExercicioRegistro;
  tipo: string;
  icone: string;
  duracao: string;
  hora: string;
  semDataExercicio: boolean;
}

interface GrupoDia {
  chave: string;
  titulo: string;
  subtitulo: string;
  totalSegundos: number;
  itens: Item[];
}

/** Histórico de exercícios agrupado por dia (horário local), do mais recente ao mais antigo. */
@Component({
  selector: 'app-dieta-exercicio-historico',
  standalone: true,
  template: `
    <div class="d-flex flex-column gap-3">
      @for (g of grupos(); track g.chave) {
        <section [attr.aria-label]="g.titulo">
          <div class="d-flex align-items-baseline justify-content-between mb-2">
            <h3 class="dia-titulo mb-0">{{ g.titulo }} <span class="dia-sub">{{ g.subtitulo }}</span></h3>
            <span class="dia-total">{{ duracao(g.totalSegundos) }}</span>
          </div>
          <ul class="list-unstyled mb-0 d-flex flex-column gap-2">
            @for (item of g.itens; track item.registro.id) {
              <li class="item d-flex align-items-center gap-3">
                <span class="tipo-icone" aria-hidden="true"><i [class]="'bi ' + item.icone"></i></span>
                <div class="flex-grow-1 min-w-0">
                  <p class="mb-0 fw-bold text-dark text-truncate">{{ item.tipo }}</p>
                  <p class="mb-0 small text-muted">
                    {{ item.duracao }} · {{ item.hora }}
                    @if (item.semDataExercicio) {
                      <span class="aviso" title="Registro antigo sem data do exercício. Edite para confirmar a data.">
                        · <i class="bi bi-info-circle" aria-hidden="true"></i> data do cadastro
                      </span>
                    }
                  </p>
                </div>
                <div class="d-flex gap-1 flex-shrink-0">
                  <button type="button" class="btn btn-light acao" (click)="editar.emit(item.registro)"
                          [attr.aria-label]="'Editar ' + item.tipo + ' de ' + g.titulo">
                    <i class="bi bi-pencil" aria-hidden="true"></i>
                  </button>
                  <button type="button" class="btn btn-light acao acao--excluir" (click)="excluir.emit(item.registro)"
                          [disabled]="excluindoId() === item.registro.id"
                          [attr.aria-label]="'Excluir ' + item.tipo + ' de ' + g.titulo">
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
        </section>
      }
    </div>
    @if (registros().length > limite()) {
      <button type="button" class="btn btn-light w-100 rounded-pill fw-semibold mt-3 mais" (click)="limite.set(limite() + PAGINA)">
        Mostrar mais ({{ registros().length - limite() }} restantes)
      </button>
    }
  `,
  styles: `
    .min-w-0 { min-width: 0; }
    .dia-titulo { font-size: 0.85rem; font-weight: 700; color: #0f172a; }
    .dia-sub { font-weight: 500; color: #94a3b8; text-transform: capitalize; }
    .dia-total { font-size: 0.78rem; font-weight: 700; color: #c2410c; }
    .item { padding: 0.7rem 0.85rem; border-radius: 1rem; background: #f8fafc; }
    .tipo-icone {
      width: 40px; height: 40px; flex-shrink: 0; border-radius: 0.8rem;
      display: flex; align-items: center; justify-content: center;
      background: #ffedd5; color: #ea580c; font-size: 1.1rem;
    }
    .aviso { color: #b45309; font-weight: 600; }
    .acao {
      width: 40px; height: 40px; padding: 0; border-radius: 0.75rem;
      display: inline-flex; align-items: center; justify-content: center;
      background: #fff; color: #475569;
    }
    .acao--excluir:hover { color: #dc2626; }
    .mais { min-height: 44px; }
  `,
})
export class DietaExercicioHistoricoComponent {
  /** Exercícios do mais recente para o mais antigo. */
  readonly registros = input.required<ExercicioRegistro[]>();
  readonly excluindoId = input<number | null>(null);
  readonly editar = output<ExercicioRegistro>();
  readonly excluir = output<ExercicioRegistro>();

  protected readonly PAGINA = PAGINA;
  protected readonly limite = signal(PAGINA);
  protected readonly duracao = formatarDuracao;

  protected readonly grupos = computed<GrupoDia[]>(() => {
    const grupos: GrupoDia[] = [];
    for (const r of this.registros().slice(0, this.limite())) {
      const d = dataEfetiva(r);
      const chave = chaveDiaLocal(d);
      let g = grupos.at(-1);
      if (!g || g.chave !== chave) {
        const relativa = formatarDataRelativa(d);
        const extenso = fmtDia.format(d);
        g = {
          chave,
          titulo: relativa === 'Hoje' || relativa === 'Ontem' ? relativa : extenso.split(',')[0]!,
          subtitulo: relativa === 'Hoje' || relativa === 'Ontem' ? extenso : extenso.split(',').slice(1).join(',').trim(),
          totalSegundos: 0,
          itens: [],
        };
        grupos.push(g);
      }
      g.totalSegundos += r.tempo;
      g.itens.push({
        registro: r,
        tipo: r.tipo_exercicio?.trim() || 'Exercício',
        icone: iconeTipo(r.tipo_exercicio),
        duracao: formatarDuracao(r.tempo),
        hora: fmtHora.format(d),
        semDataExercicio: !r.data_registro,
      });
    }
    return grupos;
  });
}
