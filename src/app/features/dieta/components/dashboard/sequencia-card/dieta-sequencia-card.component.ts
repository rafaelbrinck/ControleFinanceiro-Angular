import { Component, input, output } from '@angular/core';
import { ResumoExercicios, SecaoDados } from '@app/shared/models/dieta';
import { DietaEmptyStateComponent } from '../../empty-state/dieta-empty-state.component';
import { DietaSecaoEstadoComponent } from '../../secao-estado/dieta-secao-estado.component';
import { DietaSemanaComponent } from '../../semana/dieta-semana.component';

/** Sequência de dias ativos (dia ativo = ao menos um exercício no dia, horário local). */
@Component({
  selector: 'app-dieta-sequencia-card',
  standalone: true,
  imports: [DietaSecaoEstadoComponent, DietaEmptyStateComponent, DietaSemanaComponent],
  host: { class: 'd-block h-100' },
  template: `
    <section class="card border-0 shadow-sm rounded-4 h-100" aria-labelledby="seq-titulo">
      <div class="card-body p-3 p-md-4">
        <h2 id="seq-titulo" class="h6 fw-bold mb-3">
          <i class="bi bi-fire text-atividade me-1" aria-hidden="true"></i> Sequência de dias ativos
        </h2>

        @switch (secao().estado) {
          @case ('pronto') {
            @let r = secao().dados!;
            @if (r.totalSessoes === 0) {
              <app-dieta-empty-state
                icone="bi-fire"
                titulo="Sua sequência começa hoje"
                descricao="Cada dia com pelo menos um exercício registrado aumenta sua sequência."
                [compacto]="true"
              />
            } @else {
              <div class="d-flex align-items-center gap-3 mb-3">
                <span class="chama" [class.chama--apagada]="r.sequenciaAtual === 0" aria-hidden="true">
                  <i class="bi bi-fire"></i>
                </span>
                <div class="flex-grow-1">
                  <p class="seq-valor fw-bolder mb-0">
                    {{ r.sequenciaAtual }} <span class="seq-unidade">{{ r.sequenciaAtual === 1 ? 'dia' : 'dias' }}</span>
                  </p>
                  <p class="small text-muted mb-0">{{ mensagem(r) }}</p>
                </div>
                <div class="recorde text-center">
                  <i class="bi bi-trophy-fill" aria-hidden="true"></i>
                  <span class="d-block fw-bolder">{{ r.melhorSequencia }}</span>
                  <span class="recorde-rotulo">recorde</span>
                </div>
              </div>
              <app-dieta-semana [diasAtivos]="r.diasAtivosSemana" />
            }
          }
          @case ('erro') {
            <app-dieta-secao-estado estado="erro" [mensagem]="secao().erro" (tentarNovamente)="recarregar.emit()" />
          }
          @default {
            <app-dieta-secao-estado [linhas]="3" />
          }
        }
      </div>
    </section>
  `,
  styles: `
    .text-atividade { color: #ea580c; }
    .chama {
      width: 56px; height: 56px; flex-shrink: 0; border-radius: 1rem;
      display: flex; align-items: center; justify-content: center;
      font-size: 1.7rem; color: #fff;
      background: linear-gradient(160deg, #fb923c, #ea580c);
      box-shadow: 0 8px 18px rgba(234, 88, 12, 0.3);
    }
    .chama--apagada { background: #f1f5f9; color: #cbd5e1; box-shadow: none; }
    .seq-valor { font-size: 1.8rem; line-height: 1; color: #0f172a; }
    .seq-unidade { font-size: 1rem; font-weight: 600; color: #64748b; }
    .recorde {
      padding: 0.4rem 0.7rem; border-radius: 0.85rem;
      background: #fefce8; color: #a16207; line-height: 1.15;
    }
    .recorde-rotulo { font-size: 0.65rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; }
  `,
})
export class DietaSequenciaCardComponent {
  readonly secao = input.required<SecaoDados<ResumoExercicios>>();
  readonly recarregar = output<void>();

  protected mensagem(r: ResumoExercicios): string {
    if (r.sequenciaAtual === 0) return 'Registre um exercício hoje para começar uma nova sequência.';
    if (!r.exercitouHoje) return 'Treine hoje para manter a sequência!';
    if (r.sequenciaAtual >= r.melhorSequencia && r.sequenciaAtual > 1) return 'Você está no seu melhor momento!';
    return 'Sequência ativa. Continue assim!';
  }
}
