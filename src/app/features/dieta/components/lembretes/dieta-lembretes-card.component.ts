import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertaService } from '@app/core/services/alerta.service';
import { DietaLembretesService } from '../../services/dieta-lembretes.service';
import {
  CONFIG_LEMBRETES_PADRAO,
  ConfigLembretes,
  SituacaoPush,
  TIPOS_LEMBRETE,
  situacaoPush,
} from '../../utils/dieta-lembretes';

/** Ativar/desativar notificações neste aparelho e escolher quais lembretes receber. */
@Component({
  selector: 'app-dieta-lembretes-card',
  standalone: true,
  imports: [FormsModule],
  host: { class: 'd-block' },
  template: `
    <section class="card border-0 shadow-sm rounded-4" aria-labelledby="lembretes-titulo">
      <div class="card-body p-3 p-md-4">
        <div class="d-flex align-items-center gap-2 mb-2">
          <div class="icone" aria-hidden="true"><i class="bi bi-bell-fill"></i></div>
          <div class="flex-grow-1">
            <h2 id="lembretes-titulo" class="h6 fw-bold mb-0">Lembretes</h2>
            <p class="small text-muted mb-0">
              @if (ativo()) { Ativos neste aparelho } @else { Notificações no celular na hora certa }
            </p>
          </div>
          @if (ativo()) {
            <span class="badge rounded-pill text-bg-success">Ligado</span>
          }
        </div>

        @switch (situacao()) {
          @case ('ios_instalar') {
            <p class="small text-muted mb-0">
              No iPhone, os lembretes funcionam com o app instalado: no Safari, toque em
              <i class="bi bi-box-arrow-up" aria-label="Compartilhar"></i> → <strong>Adicionar à Tela de Início</strong>,
              abra o app por lá e volte aqui.
            </p>
          }
          @case ('sem_suporte') {
            <p class="small text-muted mb-0">Este navegador não suporta notificações. Use o app instalado no celular.</p>
          }
          @case ('indisponivel_dev') {
            <p class="small text-muted mb-0">Os lembretes só funcionam na versão publicada do app.</p>
          }
          @case ('bloqueado') {
            <p class="small text-muted mb-0">
              As notificações estão bloqueadas para este app. Libere nas configurações do navegador ou do celular e volte aqui.
            </p>
          }
          @default {
            @if (ativo()) {
              <div class="mt-2">
                @for (t of tipos; track t.campo) {
                  <div class="form-check form-switch opcao">
                    <input class="form-check-input" type="checkbox" role="switch" [id]="'lem-' + t.campo"
                           [checked]="config()[t.campo]" [disabled]="salvando()" (change)="alternar(t.campo, $event)" />
                    <label class="form-check-label" [for]="'lem-' + t.campo">
                      <span class="d-block fw-semibold"><i [class]="'bi ' + t.icone + ' me-1 text-muted'" aria-hidden="true"></i>{{ t.rotulo }}</span>
                      <span class="d-block small text-muted">{{ t.descricao }}</span>
                    </label>
                  </div>
                }
              </div>
              <div class="d-flex gap-2 mt-3 flex-wrap">
                <button type="button" class="btn btn-light rounded-pill fw-semibold flex-fill acao" [disabled]="ocupado()" (click)="testar()">
                  <i class="bi bi-send me-1" aria-hidden="true"></i> Enviar teste
                </button>
                <button type="button" class="btn btn-outline-danger rounded-pill fw-semibold flex-fill acao" [disabled]="ocupado()" (click)="desativar()">
                  Desativar neste aparelho
                </button>
              </div>
            } @else {
              <p class="small text-muted mb-3">
                Água, refeições e pesagem: o app avisa só quando faltar algo, nunca depois das 23h.
              </p>
              <button type="button" class="btn btn-success rounded-pill fw-bold w-100 acao" [disabled]="ocupado()" (click)="ativar()">
                @if (ocupado()) {
                  <span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> Ativando…
                } @else {
                  <i class="bi bi-bell me-1" aria-hidden="true"></i> Ativar lembretes
                }
              </button>
            }
          }
        }

        @if (erro(); as mensagem) {
          <div class="alert alert-danger rounded-4 py-2 small d-flex gap-2 mt-3 mb-0" role="alert">
            <i class="bi bi-exclamation-triangle-fill mt-1" aria-hidden="true"></i><span>{{ mensagem }}</span>
          </div>
        }
      </div>
    </section>
  `,
  styles: `
    .icone { width: 40px; height: 40px; flex-shrink: 0; border-radius: 0.8rem; display: grid; place-items: center;
             font-size: 1.15rem; background: #fef3c7; color: #d97706; }
    .acao { min-height: 46px; }
    .opcao { display: flex; gap: 0.75rem; align-items: flex-start; padding: 0.45rem 0 0.45rem 2.75rem; }
    .opcao .form-check-input { width: 2.5em; height: 1.4em; margin-top: 0.15rem; }
  `,
})
export class DietaLembretesCardComponent implements OnInit {
  private readonly lembretes = inject(DietaLembretesService);
  private readonly alerta = inject(AlertaService);

  protected readonly tipos = TIPOS_LEMBRETE;
  protected readonly situacao = signal<SituacaoPush>('disponivel');
  protected readonly ativo = signal(false);
  protected readonly ocupado = signal(false);
  protected readonly salvando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly config = signal<ConfigLembretes>({ ...CONFIG_LEMBRETES_PADRAO });
  private readonly configSalva = computed(() => this.lembretes.config.estado().dados);

  constructor() {
    effect(() => {
      const salva = this.configSalva();
      if (salva) this.config.set({ ...salva });
    });
  }

  async ngOnInit(): Promise<void> {
    this.situacao.set(situacaoPush(this.lembretes.ambiente()));
    if (this.situacao() !== 'disponivel') return;
    const inscrito = await this.lembretes.inscritoNesteAparelho();
    // Permissão concedida e inscrição no navegador: considera ativo e carrega as preferências.
    this.ativo.set(inscrito && Notification.permission === 'granted');
    if (this.ativo()) void this.lembretes.config.carregar();
  }

  protected async ativar(): Promise<void> {
    await this.executar(async () => {
      const res = await this.lembretes.ativar();
      this.situacao.set(situacaoPush(this.lembretes.ambiente()));
      if (!res.ok) return res;
      this.ativo.set(true);
      const teste = await this.lembretes.testar();
      if (teste.ok) this.alerta.sucesso('Lembretes ativados', 'Enviamos uma notificação de teste para este aparelho.');
      return teste;
    });
  }

  protected async desativar(): Promise<void> {
    await this.executar(async () => {
      const res = await this.lembretes.desativar();
      if (res.ok) this.ativo.set(false);
      return res;
    });
  }

  protected async testar(): Promise<void> {
    await this.executar(() => this.lembretes.testar());
  }

  protected async alternar(campo: keyof ConfigLembretes, evento: Event): Promise<void> {
    const valor = (evento.target as HTMLInputElement).checked;
    const anterior = this.config();
    const nova = { ...anterior, [campo]: valor };
    this.config.set(nova);
    this.erro.set(null);
    this.salvando.set(true);
    try {
      const res = await this.lembretes.salvarConfig(nova);
      if (!res.ok) {
        this.config.set(anterior);
        this.erro.set(res.erro);
      }
    } finally {
      this.salvando.set(false);
    }
  }

  private async executar(acao: () => Promise<{ ok: boolean; erro?: string }>): Promise<void> {
    if (this.ocupado()) return;
    this.erro.set(null);
    this.ocupado.set(true);
    try {
      const res = await acao();
      if (!res.ok) this.erro.set(res.erro ?? 'Não foi possível concluir.');
    } finally {
      this.ocupado.set(false);
    }
  }
}
