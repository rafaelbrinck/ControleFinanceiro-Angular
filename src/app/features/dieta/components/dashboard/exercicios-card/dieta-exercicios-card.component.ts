import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ResumoExercicios, SecaoDados } from '@app/shared/models/dieta';
import { formatarDataRelativa, formatarDuracao } from '../../../utils/dieta-datas';
import { DietaEmptyStateComponent } from '../../empty-state/dieta-empty-state.component';
import { DietaSecaoEstadoComponent } from '../../secao-estado/dieta-secao-estado.component';

@Component({
  selector: 'app-dieta-exercicios-card',
  standalone: true,
  imports: [RouterLink, DietaSecaoEstadoComponent, DietaEmptyStateComponent],
  host: { class: 'd-block h-100' },
  template: `
    <section class="card border-0 shadow-sm rounded-4 h-100" aria-labelledby="ex-card-titulo">
      <div class="card-body p-3 p-md-4 d-flex flex-column">
        <div class="d-flex align-items-center justify-content-between mb-3">
          <h2 id="ex-card-titulo" class="h6 fw-bold mb-0">
            <i class="bi bi-lightning-charge-fill text-atividade me-1" aria-hidden="true"></i> Exercícios
          </h2>
          <a class="small fw-semibold text-decoration-none text-dieta" routerLink="/dieta/exercicios">
            Histórico <i class="bi bi-chevron-right" aria-hidden="true"></i>
          </a>
        </div>

        @switch (secao().estado) {
          @case ('pronto') {
            @let r = secao().dados!;
            @if (r.totalSessoes === 0) {
              <app-dieta-empty-state
                icone="bi-bicycle"
                titulo="Nenhum exercício registrado"
                descricao="Registre seu primeiro treino para começar a acumular tempo ativo."
                [compacto]="true"
              >
                <a class="btn btn-sm btn-success rounded-pill px-3 fw-semibold" routerLink="/dieta/exercicios" [queryParams]="{ acao: 'registrar' }">
                  <i class="bi bi-plus-lg me-1" aria-hidden="true"></i> Registrar exercício
                </a>
              </app-dieta-empty-state>
            } @else {
              <div class="row g-2">
                <div class="col-6">
                  <div class="bloco bloco--destaque">
                    <span class="bloco-rotulo">Nesta semana</span>
                    <span class="bloco-valor">{{ duracao(r.segundosSemana) }}</span>
                    <span class="bloco-detalhe">
                      {{ r.sessoesSemana }} {{ r.sessoesSemana === 1 ? 'sessão' : 'sessões' }}
                    </span>
                  </div>
                </div>
                <div class="col-6">
                  <div class="bloco">
                    <span class="bloco-rotulo">No total</span>
                    <span class="bloco-valor">{{ duracao(r.totalSegundos) }}</span>
                    <span class="bloco-detalhe">
                      {{ r.totalSessoes }} {{ r.totalSessoes === 1 ? 'sessão' : 'sessões' }} ·
                      {{ r.diasAtivosTotal }} {{ r.diasAtivosTotal === 1 ? 'dia ativo' : 'dias ativos' }}
                    </span>
                  </div>
                </div>
              </div>

              @if (r.ultimaAtividade; as u) {
                <div class="ultima mt-3 d-flex align-items-center gap-3">
                  <span class="ultima-icone" aria-hidden="true"><i class="bi bi-activity"></i></span>
                  <div class="min-w-0 flex-grow-1">
                    <p class="small text-muted mb-0">Atividade mais recente</p>
                    <p class="fw-bold text-dark mb-0 text-truncate">{{ u.tipo }}</p>
                  </div>
                  <div class="text-end flex-shrink-0">
                    <p class="fw-bold text-dark mb-0">{{ duracao(u.segundos) }}</p>
                    <p class="small text-muted mb-0">{{ data(u.data) }}</p>
                  </div>
                </div>
              }
            }
          }
          @case ('erro') {
            <app-dieta-secao-estado estado="erro" [mensagem]="secao().erro" (tentarNovamente)="recarregar.emit()" />
          }
          @default {
            <app-dieta-secao-estado [linhas]="4" />
          }
        }
      </div>
    </section>
  `,
  styles: `
    .min-w-0 { min-width: 0; }
    .text-dieta { color: var(--dieta-accent, #059669); }
    .text-atividade { color: #ea580c; }
    .bloco {
      display: flex; flex-direction: column; gap: 0.1rem;
      padding: 0.85rem; border-radius: 1rem; height: 100%;
      background: #f8fafc;
    }
    .bloco--destaque { background: #fff7ed; }
    .bloco-rotulo { font-size: 0.68rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
    .bloco-valor { font-size: 1.45rem; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; }
    .bloco--destaque .bloco-valor { color: #c2410c; }
    .bloco-detalhe { font-size: 0.8rem; color: #64748b; }
    .ultima { padding: 0.75rem; border-radius: 1rem; border: 1px solid #f1f5f9; }
    .ultima-icone {
      width: 40px; height: 40px; flex-shrink: 0; border-radius: 0.8rem;
      display: flex; align-items: center; justify-content: center;
      background: #ffedd5; color: #ea580c;
    }
  `,
})
export class DietaExerciciosCardComponent {
  readonly secao = input.required<SecaoDados<ResumoExercicios>>();
  readonly recarregar = output<void>();

  protected readonly duracao = formatarDuracao;
  protected readonly data = (d: Date) => formatarDataRelativa(d);
}
