import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AlertaService } from '@app/core/services/alerta.service';
import { DietaAguaService } from '../../../services/dieta-agua.service';
import {
  AGUA_META_MAX,
  AGUA_META_MIN,
  AGUA_META_PASSO,
  ATALHOS_AGUA,
  formatarLitros,
} from '../../../utils/dieta-agua';
import { avisarSucesso } from '../../../utils/dieta-feedback';
import { DietaSecaoEstadoComponent } from '../../secao-estado/dieta-secao-estado.component';

const fmtHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Água de hoje: registro em 1 toque, desfazer o último e meta diária. */
@Component({
  selector: 'app-dieta-agua-card',
  standalone: true,
  imports: [DietaSecaoEstadoComponent],
  host: { class: 'd-block h-100' },
  template: `
    <section class="card border-0 shadow-sm rounded-4 h-100" aria-labelledby="agua-titulo">
      <div class="card-body p-3 p-md-4">
        <div class="d-flex align-items-center justify-content-between mb-3">
          <h2 id="agua-titulo" class="h6 fw-bold mb-0">
            <i class="bi bi-droplet-fill text-agua me-1" aria-hidden="true"></i> Água hoje
          </h2>
          @if (estado().estado === 'pronto' && !editandoMeta()) {
            <button type="button" class="btn btn-sm btn-light rounded-pill fw-semibold" (click)="abrirMeta()">
              <i class="bi bi-bullseye me-1" aria-hidden="true"></i>Meta
            </button>
          }
        </div>

        @switch (estado().estado) {
          @case ('pronto') {
            @let r = estado().dados!;
            @if (editandoMeta()) {
              <p class="small text-muted mb-2">Quanto você quer beber por dia?</p>
              <div class="d-flex align-items-center justify-content-center gap-3 mb-3">
                <button type="button" class="btn btn-light passo" (click)="ajustarMeta(-1)"
                        [disabled]="metaRascunho() <= META_MIN" aria-label="Diminuir meta">
                  <i class="bi bi-dash-lg" aria-hidden="true"></i>
                </button>
                <span class="meta-valor" aria-live="polite">{{ litros(metaRascunho()) }}</span>
                <button type="button" class="btn btn-light passo" (click)="ajustarMeta(1)"
                        [disabled]="metaRascunho() >= META_MAX" aria-label="Aumentar meta">
                  <i class="bi bi-plus-lg" aria-hidden="true"></i>
                </button>
              </div>
              <div class="d-flex gap-2">
                <button type="button" class="btn btn-light rounded-pill fw-semibold flex-fill acao" (click)="editandoMeta.set(false)"
                        [disabled]="ocupado()">Cancelar</button>
                <button type="button" class="btn btn-primary rounded-pill fw-bold flex-fill acao" (click)="salvarMeta()"
                        [disabled]="ocupado()">Salvar meta</button>
              </div>
            } @else {
              <div class="d-flex align-items-end gap-2">
                <span class="total">{{ litros(r.totalMl) }}</span>
                <span class="text-muted fw-semibold pb-1">de {{ litros(r.metaMl) }}</span>
                @if (r.totalMl >= r.metaMl) {
                  <span class="badge rounded-pill text-bg-success ms-auto mb-1">Meta batida!</span>
                }
              </div>
              <div class="trilha mt-2" role="progressbar" [attr.aria-valuenow]="pct()" aria-valuemin="0"
                   aria-valuemax="100" aria-label="Água de hoje em relação à meta">
                <div class="trilha-fill" [style.width.%]="largura()"></div>
              </div>
              @if (!r.metaDefinida) {
                <p class="small text-muted mt-2 mb-0">Usando a meta padrão de 2 L. Toque em <strong>Meta</strong> para ajustar.</p>
              }

              <div class="atalhos mt-3">
                @for (a of atalhos; track a.ml) {
                  <button type="button" class="btn atalho" (click)="adicionar(a.ml)" [disabled]="ocupado()"
                          [attr.aria-label]="'Adicionar ' + a.rotulo + ', ' + a.ml + ' ml'">
                    <i [class]="'bi ' + a.icone" aria-hidden="true"></i>
                    <span class="fw-bold">+{{ a.ml }} ml</span>
                    <span class="atalho-rotulo">{{ a.rotulo }}</span>
                  </button>
                }
              </div>

              @if (r.registros[0]; as ultimo) {
                <div class="d-flex align-items-center justify-content-between mt-2 small text-muted">
                  <span>Último: {{ ultimo.ml }} ml às {{ hora(ultimo.data_registro) }}</span>
                  <button type="button" class="btn btn-link btn-sm p-0 fw-semibold link-desfazer" (click)="desfazer(ultimo.id)"
                          [disabled]="ocupado()">
                    <i class="bi bi-arrow-counterclockwise me-1" aria-hidden="true"></i>Desfazer
                  </button>
                </div>
              }
            }
          }
          @case ('erro') {
            <app-dieta-secao-estado estado="erro" [mensagem]="estado().erro" (tentarNovamente)="recarregar()" />
          }
          @default {
            <app-dieta-secao-estado [linhas]="3" />
          }
        }
      </div>
    </section>
  `,
  styles: `
    .text-agua { color: #0284c7; }
    .total { font-size: 1.9rem; font-weight: 800; line-height: 1; color: #0f172a; }
    .trilha { height: 10px; border-radius: 999px; background: #f1f5f9; overflow: hidden; }
    .trilha-fill { height: 100%; border-radius: inherit; background: linear-gradient(90deg, #7dd3fc, #0284c7); transition: width 0.6s cubic-bezier(0.16, 1, 0.3, 1); }
    .atalhos { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; }
    .atalho {
      display: flex; flex-direction: column; align-items: center; gap: 0.1rem;
      min-height: 64px; padding: 0.45rem 0.25rem; border-radius: 0.9rem;
      background: #f0f9ff; color: #0369a1; border: 1px solid #e0f2fe; font-size: 0.85rem;
    }
    .atalho:hover, .atalho:focus-visible { background: #e0f2fe; color: #075985; }
    .atalho i { font-size: 1.15rem; }
    .atalho-rotulo { font-size: 0.68rem; color: #64748b; }
    .link-desfazer { color: #b45309; text-decoration: none; }
    .passo { width: 48px; height: 48px; border-radius: 50%; }
    .meta-valor { min-width: 90px; text-align: center; font-size: 1.6rem; font-weight: 800; color: #0f172a; }
    .acao { min-height: 44px; }
    @media (prefers-reduced-motion: reduce) { .trilha-fill { transition: none; } }
  `,
})
export class DietaAguaCardComponent implements OnInit {
  private readonly agua = inject(DietaAguaService);
  private readonly alertaService = inject(AlertaService);

  protected readonly estado = this.agua.hoje.estado;
  protected readonly atalhos = ATALHOS_AGUA;
  protected readonly META_MIN = AGUA_META_MIN;
  protected readonly META_MAX = AGUA_META_MAX;
  protected readonly litros = formatarLitros;
  protected readonly hora = (iso: string) => fmtHora.format(new Date(iso));

  protected readonly ocupado = signal(false);
  protected readonly editandoMeta = signal(false);
  protected readonly metaRascunho = signal(2000);

  protected readonly pct = computed(() => {
    const r = this.estado().dados;
    return r ? Math.round((r.totalMl / r.metaMl) * 100) : 0;
  });
  protected readonly largura = computed(() => Math.min(100, this.pct()));

  ngOnInit(): void {
    void this.agua.hoje.carregar();
  }

  protected recarregar(): void {
    void this.agua.hoje.carregar(true);
  }

  protected async adicionar(ml: number): Promise<void> {
    const antes = this.estado().dados;
    await this.executar(async () => {
      const res = await this.agua.adicionar(ml);
      if (!res.ok) return this.alertaService.erro('Não foi possível registrar', res.erro);
      // Comemora só ao bater a meta (ou com conquista nova); no resto, o card já mostra.
      const depois = this.estado().dados;
      const bateuAgora = !!antes && !!depois && antes.totalMl < antes.metaMl && depois.totalMl >= depois.metaMl;
      if (bateuAgora || res.conquistas?.length) {
        avisarSucesso(this.alertaService, 'Meta de água batida! 💧', `Você bebeu ${formatarLitros(depois?.totalMl ?? 0)} hoje.`, res);
      }
    });
  }

  protected async desfazer(id: string): Promise<void> {
    await this.executar(async () => {
      const res = await this.agua.excluir(id);
      if (!res.ok) this.alertaService.erro('Não foi possível desfazer', res.erro);
    });
  }

  protected abrirMeta(): void {
    this.metaRascunho.set(this.estado().dados?.metaMl ?? 2000);
    this.editandoMeta.set(true);
  }

  protected ajustarMeta(direcao: 1 | -1): void {
    const v = this.metaRascunho() + direcao * AGUA_META_PASSO;
    this.metaRascunho.set(Math.min(AGUA_META_MAX, Math.max(AGUA_META_MIN, v)));
  }

  protected async salvarMeta(): Promise<void> {
    await this.executar(async () => {
      const res = await this.agua.salvarMeta(this.metaRascunho());
      if (!res.ok) return this.alertaService.erro('Não foi possível salvar', res.erro);
      this.editandoMeta.set(false);
      avisarSucesso(this.alertaService, 'Meta de água salva', `Sua meta agora é ${formatarLitros(this.metaRascunho())} por dia.`, res);
    });
  }

  private async executar(fn: () => Promise<void>): Promise<void> {
    if (this.ocupado()) return;
    this.ocupado.set(true);
    try {
      await fn();
    } finally {
      this.ocupado.set(false);
    }
  }
}
