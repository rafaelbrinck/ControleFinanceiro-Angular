import { Component, OnInit, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DietaDuplaService } from '../../../services/dieta-dupla.service';
import { TREINOS_META_DUPLA, progressoDesafioTreinos } from '../../../utils/dieta-dupla';

/** Atalho para o modo casal no Início: convite ou desafio da semana em andamento. */
@Component({
  selector: 'app-dieta-dupla-card',
  standalone: true,
  imports: [RouterLink],
  host: { class: 'd-block h-100' },
  template: `
    <a routerLink="/dieta/dupla" class="card border-0 shadow-sm rounded-4 h-100 text-decoration-none cartao"
       aria-label="Abrir modo Em dupla">
      <div class="card-body p-3 d-flex align-items-center gap-3">
        <div class="icone" aria-hidden="true"><i class="bi bi-people-fill"></i></div>
        <div class="flex-grow-1 min-w-0">
          @switch (resumo().tipo) {
            @case ('ativa') {
              <p class="fw-bold text-dark mb-0 text-truncate">Você e {{ resumo().nome }}</p>
              @if (resumo().progresso !== null) {
                <p class="small text-muted mb-1">Desafio da semana: cada um treinar {{ meta }}x</p>
                <div class="trilho" aria-hidden="true"><div class="trilho-fill" [style.width.%]="resumo().progresso"></div></div>
              } @else {
                <p class="small text-muted mb-0">Veja o progresso de vocês</p>
              }
            }
            @case ('pendente') {
              <p class="fw-bold text-dark mb-0">Convite aguardando</p>
              <p class="small text-muted mb-0">Seu par ainda precisa digitar o código</p>
            }
            @case ('erro') {
              <p class="fw-bold text-dark mb-0">Em dupla</p>
              <p class="small text-muted mb-0">Toque para ver os detalhes</p>
            }
            @default {
              <p class="fw-bold text-dark mb-0">Em dupla</p>
              <p class="small text-muted mb-0">Conecte-se com seu par e façam o desafio semanal juntos</p>
            }
          }
        </div>
        <i class="bi bi-chevron-right text-muted" aria-hidden="true"></i>
      </div>
    </a>
  `,
  styles: `
    .cartao { transition: transform 0.15s ease; }
    .cartao:hover { transform: translateY(-1px); }
    .icone { width: 44px; height: 44px; flex-shrink: 0; border-radius: 0.9rem; display: grid; place-items: center;
             font-size: 1.3rem; background: #ede9fe; color: #7c3aed; }
    .min-w-0 { min-width: 0; }
    .trilho { height: 6px; border-radius: 999px; background: #ede9fe; overflow: hidden; }
    .trilho-fill { height: 100%; border-radius: inherit; background: #7c3aed; transition: width 0.6s ease; }
  `,
})
export class DietaDuplaCardComponent implements OnInit {
  private readonly dupla = inject(DietaDuplaService);
  protected readonly meta = TREINOS_META_DUPLA;

  protected readonly resumo = computed(() => {
    const s = this.dupla.painel.estado();
    if (s.estado === 'erro') return { tipo: 'erro', nome: '', progresso: null };
    const p = s.dados;
    if (!p) return { tipo: 'carregando', nome: '', progresso: null };
    if (p.status === 'ativa') {
      return {
        tipo: 'ativa',
        nome: p.par.apelido ?? 'seu par',
        progresso: p.par.compartilhaProgresso ? progressoDesafioTreinos(p.eu.treinosSemana, p.par.treinosSemana) : null,
      };
    }
    return { tipo: p.status, nome: '', progresso: null };
  });

  ngOnInit(): void {
    void this.dupla.painel.carregar();
  }
}
