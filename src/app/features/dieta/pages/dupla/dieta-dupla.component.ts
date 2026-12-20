import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertaService } from '@app/core/services/alerta.service';
import { DietaPageHeaderComponent } from '../../components/page-header/dieta-page-header.component';
import { DietaSecaoEstadoComponent } from '../../components/secao-estado/dieta-secao-estado.component';
import { DietaDuplaService } from '../../services/dieta-dupla.service';
import { formatarInteiro, formatarPeso } from '../../utils/dieta-datas';
import {
  PREFERENCIAS_PADRAO,
  PreferenciasDupla,
  ResumoPessoaDupla,
  TREINOS_META_DUPLA,
  progressoDesafioTreinos,
  quemLidera,
} from '../../utils/dieta-dupla';

interface LinhaComparacao {
  rotulo: string;
  icone: string;
  eu: string;
  par: string;
  lider: 'eu' | 'par' | 'empate' | null;
}

const fmtDataHora = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const fmtData = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });

@Component({
  selector: 'app-dieta-dupla',
  standalone: true,
  imports: [FormsModule, DietaPageHeaderComponent, DietaSecaoEstadoComponent],
  template: `
    <div class="mx-auto" style="max-width: 900px">
      <app-dieta-page-header titulo="Em dupla" subtitulo="Acompanhem o progresso um do outro" icone="bi-people-fill" />

      @switch (painel().estado) {
        @case ('pronto') {
          @let p = painel().dados!;
          @switch (p.status) {
            @case ('ativa') {
              @if (p.status === 'ativa') {
                <section class="card border-0 shadow-sm rounded-4 mb-3" aria-labelledby="dupla-titulo">
                  <div class="card-body p-3 p-md-4">
                    <div class="d-flex align-items-center gap-3 mb-3">
                      <div class="avatares" aria-hidden="true">
                        <span class="avatar avatar--eu">{{ inicial(p.eu.apelido, 'V') }}</span>
                        <span class="avatar avatar--par">{{ inicial(p.par.apelido, 'P') }}</span>
                      </div>
                      <div class="min-w-0">
                        <h2 id="dupla-titulo" class="h6 fw-bold mb-0 text-truncate">
                          Você e {{ p.par.apelido ?? 'seu par' }}
                        </h2>
                        @if (p.desde) {
                          <p class="small text-muted mb-0">Juntos desde {{ dataLonga(p.desde) }}</p>
                        }
                      </div>
                    </div>

                    @if (!p.par.compartilhaProgresso) {
                      <p class="small text-muted mb-0">
                        <i class="bi bi-eye-slash me-1" aria-hidden="true"></i>
                        {{ p.par.apelido ?? 'Seu par' }} pausou o compartilhamento de progresso.
                      </p>
                    } @else {
                      @let desafio = progressoDesafio(p.eu, p.par);
                      <div class="desafio mb-3">
                        <div class="d-flex justify-content-between align-items-center small">
                          <span class="fw-bold text-dark">
                            <i class="bi bi-flag-fill text-dieta me-1" aria-hidden="true"></i>Desafio da semana
                          </span>
                          <span class="fw-semibold" [class.text-success]="desafio === 100">{{ desafio }}%</span>
                        </div>
                        <p class="small text-muted mb-1">Cada um treinar {{ metaTreinos }}x até domingo.</p>
                        <div class="trilho" role="progressbar" [attr.aria-valuenow]="desafio" aria-valuemin="0" aria-valuemax="100"
                             aria-label="Progresso do desafio da semana">
                          <div class="trilho-fill" [style.width.%]="desafio"></div>
                        </div>
                        <div class="d-flex justify-content-between small mt-1 text-muted">
                          <span>Você: {{ min(p.eu.treinosSemana) }}/{{ metaTreinos }}</span>
                          <span>{{ p.par.apelido ?? 'Par' }}: {{ min(p.par.treinosSemana) }}/{{ metaTreinos }}</span>
                        </div>
                      </div>

                      <div class="tabela" role="table" aria-label="Comparação da semana">
                        <div class="linha linha--cab" role="row">
                          <span role="columnheader">Esta semana</span>
                          <span role="columnheader" class="text-end">Você</span>
                          <span role="columnheader" class="text-end text-truncate">{{ p.par.apelido ?? 'Par' }}</span>
                        </div>
                        @for (l of linhas(); track l.rotulo) {
                          <div class="linha" role="row">
                            <span role="cell"><i [class]="'bi ' + l.icone + ' me-1 text-muted'" aria-hidden="true"></i>{{ l.rotulo }}</span>
                            <span role="cell" class="text-end" [class.lider]="l.lider === 'eu'">{{ l.eu }}</span>
                            <span role="cell" class="text-end" [class.lider]="l.lider === 'par'">{{ l.par }}</span>
                          </div>
                        }
                      </div>
                      <p class="small text-muted mt-2 mb-0">
                        Peso e alimentação aparecem só se a pessoa escolher compartilhar. O peso nunca é mostrado, apenas a variação da média semanal.
                      </p>
                    }
                  </div>
                </section>
              }
            }

            @case ('pendente') {
              @if (p.status === 'pendente') {
                <section class="card border-0 shadow-sm rounded-4 mb-3">
                  <div class="card-body p-3 p-md-4 text-center">
                    <p class="small text-muted mb-1">Envie este código para seu par digitar no app dele(a):</p>
                    <p class="codigo mb-1" aria-live="polite">{{ formatarCodigo(p.codigo) }}</p>
                    <p class="small text-muted mb-3">Válido até {{ dataHora(p.expira) }}</p>
                    <div class="d-flex gap-2 justify-content-center flex-wrap">
                      <button type="button" class="btn btn-success rounded-pill fw-semibold px-4 acao" (click)="compartilhar(p.codigo)">
                        <i class="bi bi-share me-1" aria-hidden="true"></i> Enviar código
                      </button>
                      <button type="button" class="btn btn-light rounded-pill fw-semibold px-4 acao" [disabled]="ocupado()" (click)="encerrar(false)">
                        Cancelar convite
                      </button>
                    </div>
                  </div>
                </section>
              }
              <section class="card border-0 shadow-sm rounded-4 mb-3">
                <div class="card-body p-3 p-md-4">
                  <h2 class="h6 fw-bold">Ou recebeu um código?</h2>
                  <form class="d-flex gap-2" (ngSubmit)="entrar()" novalidate>
                    <input class="form-control rounded-4 text-uppercase" name="codigo2" maxlength="12" autocomplete="off"
                           placeholder="Ex.: 8F3A 21C0" aria-label="Código recebido" [ngModel]="codigo()" (ngModelChange)="codigo.set($event)" />
                    <button type="submit" class="btn btn-success rounded-pill fw-semibold px-4" [disabled]="ocupado()">Entrar</button>
                  </form>
                </div>
              </section>
            }

            @default {
              <section class="card border-0 shadow-sm rounded-4 mb-3">
                <div class="card-body p-3 p-md-4">
                  <div class="text-center mb-3">
                    <div class="icone-grande mx-auto mb-2" aria-hidden="true"><i class="bi bi-people-fill"></i></div>
                    <h2 class="h6 fw-bold mb-1">Façam isso juntos</h2>
                    <p class="small text-muted mb-0">
                      Conecte-se com seu par para ver o progresso um do outro e cumprir o desafio semanal. Cada um escolhe o que compartilha.
                    </p>
                  </div>
                  <button type="button" class="btn btn-success rounded-pill fw-bold w-100 acao mb-3" [disabled]="ocupado()" (click)="criarConvite()">
                    @if (ocupado()) {
                      <span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
                    } @else {
                      <i class="bi bi-qr-code me-1" aria-hidden="true"></i>
                    }
                    Gerar meu código de convite
                  </button>
                  <form class="d-flex gap-2" (ngSubmit)="entrar()" novalidate>
                    <input class="form-control rounded-4 text-uppercase" name="codigo" maxlength="12" autocomplete="off"
                           placeholder="Tenho um código" aria-label="Código recebido" [ngModel]="codigo()" (ngModelChange)="codigo.set($event)" />
                    <button type="submit" class="btn btn-outline-success rounded-pill fw-semibold px-4" [disabled]="ocupado()">Entrar</button>
                  </form>
                </div>
              </section>
            }
          }

          @if (erro(); as mensagem) {
            <div class="alert alert-danger rounded-4 py-2 small d-flex gap-2" role="alert">
              <i class="bi bi-exclamation-triangle-fill mt-1" aria-hidden="true"></i><span>{{ mensagem }}</span>
            </div>
          }

          <section class="card border-0 shadow-sm rounded-4 mb-3" aria-labelledby="priv-titulo">
            <div class="card-body p-3 p-md-4">
              <h2 id="priv-titulo" class="h6 fw-bold mb-1"><i class="bi bi-shield-lock me-1 text-dieta" aria-hidden="true"></i> O que eu compartilho</h2>
              <p class="small text-muted mb-3">Seu par vê só um resumo. Seus registros continuam visíveis apenas para você.</p>
              <form (ngSubmit)="salvarPreferencias()" novalidate>
                <div class="form-floating mb-3">
                  <input id="apelido" name="apelido" class="form-control rounded-4" maxlength="30" placeholder="Apelido"
                         [ngModel]="prefs().apelido ?? ''" (ngModelChange)="alterar({ apelido: $event })" />
                  <label for="apelido">Como seu par vê você (apelido)</label>
                </div>
                @for (op of opcoes; track op.campo) {
                  <div class="form-check form-switch opcao">
                    <input class="form-check-input" type="checkbox" role="switch" [id]="op.campo" [name]="op.campo"
                           [ngModel]="prefs()[op.campo]" (ngModelChange)="alterarCampo(op.campo, $event)" />
                    <label class="form-check-label" [for]="op.campo">
                      <span class="d-block fw-semibold">{{ op.rotulo }}</span>
                      <span class="d-block small text-muted">{{ op.descricao }}</span>
                    </label>
                  </div>
                }
                <button type="submit" class="btn btn-success rounded-pill fw-semibold w-100 acao mt-2" [disabled]="salvando() || !alterado()">
                  @if (salvando()) {
                    <span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> Salvando…
                  } @else {
                    Salvar preferências
                  }
                </button>
              </form>
            </div>
          </section>

          @if (p.status === 'ativa') {
            <div class="text-center mb-4">
              <button type="button" class="btn btn-link text-danger small" [disabled]="ocupado()" (click)="encerrar(true)">
                Encerrar dupla
              </button>
            </div>
          }
        }
        @case ('erro') {
          <app-dieta-secao-estado estado="erro" [mensagem]="painel().erro" (tentarNovamente)="carregar(true)" />
        }
        @default {
          <app-dieta-secao-estado [linhas]="6" />
        }
      }
    </div>
  `,
  styles: `
    .text-dieta { color: var(--dieta-accent, #059669); }
    .acao { min-height: 48px; }
    .avatares { display: flex; flex-shrink: 0; }
    .avatar { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; font-weight: 800;
              color: #fff; border: 3px solid #fff; }
    .avatar--eu { background: var(--area, #059669); }
    .avatar--par { background: #7c3aed; margin-left: -12px; }
    .min-w-0 { min-width: 0; }
    .desafio { padding: 0.8rem 1rem; border-radius: 1rem; background: #f0fdf4; }
    .trilho { height: 8px; border-radius: 999px; background: #dcfce7; overflow: hidden; }
    .trilho-fill { height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--area-claro, #34d399), var(--area, #059669)); transition: width 0.6s ease; }
    .linha { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) minmax(0, 1fr); gap: 0.5rem;
             padding: 0.55rem 0.25rem; border-bottom: 1px solid #f1f5f9; font-size: 0.9rem; }
    .linha--cab { font-size: 0.7rem; font-weight: 700; text-transform: uppercase; color: #94a3b8; }
    .lider { font-weight: 800; color: var(--area-forte, #047857); }
    .codigo { font-size: 2rem; font-weight: 800; letter-spacing: 0.2em; color: #0f172a; font-variant-numeric: tabular-nums; }
    .icone-grande { width: 56px; height: 56px; border-radius: 1rem; display: grid; place-items: center; font-size: 1.6rem;
                    background: #ede9fe; color: #7c3aed; }
    .opcao { display: flex; gap: 0.75rem; align-items: flex-start; padding: 0.5rem 0 0.5rem 2.75rem; }
    .opcao .form-check-input { width: 2.5em; height: 1.4em; margin-top: 0.15rem; }
  `,
})
export class DietaDuplaComponent implements OnInit {
  private readonly dupla = inject(DietaDuplaService);
  private readonly alerta = inject(AlertaService);

  protected readonly painel = this.dupla.painel.estado;
  protected readonly metaTreinos = TREINOS_META_DUPLA;
  protected readonly codigo = signal('');
  protected readonly ocupado = signal(false);
  protected readonly salvando = signal(false);
  protected readonly erro = signal<string | null>(null);

  protected readonly prefs = signal<PreferenciasDupla>({ ...PREFERENCIAS_PADRAO });
  private readonly prefsSalvas = computed(() => this.dupla.preferencias.estado().dados ?? PREFERENCIAS_PADRAO);
  protected readonly alterado = computed(() => JSON.stringify(this.prefs()) !== JSON.stringify(this.prefsSalvas()));

  protected readonly opcoes: readonly { campo: 'compartilharProgresso' | 'compartilharPeso' | 'compartilharAlimentacao'; rotulo: string; descricao: string }[] = [
    { campo: 'compartilharProgresso', rotulo: 'Progresso', descricao: 'Nível, XP, conquistas, treinos e dias de água' },
    { campo: 'compartilharAlimentacao', rotulo: 'Alimentação', descricao: 'Dias com registro e dias dentro da meta (sem o que você comeu)' },
    { campo: 'compartilharPeso', rotulo: 'Variação de peso', descricao: 'Só quanto a média semanal subiu ou desceu, nunca o seu peso' },
  ];

  protected readonly linhas = computed<LinhaComparacao[]>(() => {
    const p = this.painel().dados;
    if (!p || p.status !== 'ativa') return [];
    const eu = p.eu;
    const par = p.par;
    const n = (v: number | null) => (v === null ? '—' : formatarInteiro(v));
    const linhas: LinhaComparacao[] = [
      { rotulo: 'XP ganho', icone: 'bi-stars', eu: n(eu.xpSemana), par: n(par.xpSemana), lider: quemLidera(eu.xpSemana, par.xpSemana) },
      { rotulo: 'Treinos', icone: 'bi-lightning-charge', eu: n(eu.treinosSemana), par: n(par.treinosSemana), lider: quemLidera(eu.treinosSemana, par.treinosSemana) },
      { rotulo: 'Minutos', icone: 'bi-stopwatch', eu: n(eu.minutosSemana), par: n(par.minutosSemana), lider: quemLidera(eu.minutosSemana, par.minutosSemana) },
      { rotulo: 'Dias de água', icone: 'bi-droplet-fill', eu: n(eu.diasAguaSemana), par: n(par.diasAguaSemana), lider: quemLidera(eu.diasAguaSemana, par.diasAguaSemana) },
    ];
    if (par.diasAlimentacaoSemana !== null) {
      linhas.push(
        { rotulo: 'Dias registrando', icone: 'bi-egg-fried', eu: n(eu.diasAlimentacaoSemana), par: n(par.diasAlimentacaoSemana), lider: quemLidera(eu.diasAlimentacaoSemana, par.diasAlimentacaoSemana) },
        { rotulo: 'Dias na meta', icone: 'bi-bullseye', eu: n(eu.diasMetaCaloriasSemana), par: n(par.diasMetaCaloriasSemana), lider: quemLidera(eu.diasMetaCaloriasSemana, par.diasMetaCaloriasSemana) },
      );
    }
    if (par.variacaoPesoSemana !== null || eu.variacaoPesoSemana !== null) {
      const v = (x: number | null) => (x === null ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${formatarPeso(Math.abs(x))} kg`);
      linhas.push({ rotulo: 'Peso (média)', icone: 'bi-speedometer', eu: v(eu.variacaoPesoSemana), par: v(par.variacaoPesoSemana), lider: null });
    }
    linhas.push(
      { rotulo: 'Nível', icone: 'bi-award', eu: eu.nivel === null ? '—' : String(eu.nivel), par: par.nivel === null ? '—' : String(par.nivel), lider: null },
      { rotulo: 'Conquistas', icone: 'bi-trophy', eu: n(eu.conquistas), par: n(par.conquistas), lider: null },
    );
    return linhas;
  });

  constructor() {
    // Carregou as preferências salvas → preenche o formulário.
    effect(() => {
      const salvas = this.dupla.preferencias.estado().dados;
      if (salvas) this.prefs.set({ ...salvas });
    });
  }

  ngOnInit(): void {
    this.carregar();
  }

  protected carregar(forcar = false): void {
    void this.dupla.painel.carregar(forcar);
    void this.dupla.preferencias.carregar(forcar);
  }

  protected inicial(apelido: string | null, padrao: string): string {
    return (apelido?.trim()[0] ?? padrao).toUpperCase();
  }
  protected min(v: number | null): number {
    return Math.min(TREINOS_META_DUPLA, v ?? 0);
  }
  protected progressoDesafio(eu: ResumoPessoaDupla, par: ResumoPessoaDupla): number {
    return progressoDesafioTreinos(eu.treinosSemana, par.treinosSemana);
  }
  protected formatarCodigo(c: string): string {
    return c.length === 8 ? `${c.slice(0, 4)} ${c.slice(4)}` : c;
  }
  protected dataHora(iso: string): string {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : fmtDataHora.format(d);
  }
  protected dataLonga(iso: string): string {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : fmtData.format(d);
  }

  protected alterar(parcial: Partial<PreferenciasDupla>): void {
    this.prefs.update((p) => ({ ...p, ...parcial }));
  }
  protected alterarCampo(campo: 'compartilharProgresso' | 'compartilharPeso' | 'compartilharAlimentacao', valor: boolean): void {
    this.alterar({ [campo]: !!valor });
  }

  protected async criarConvite(): Promise<void> {
    await this.executar(() => this.dupla.criarConvite());
  }

  protected async entrar(): Promise<void> {
    const ok = await this.executar(() => this.dupla.entrar(this.codigo()));
    if (ok) {
      this.codigo.set('');
      this.alerta.sucesso('Dupla formada!', 'Agora vocês acompanham o progresso um do outro.');
    }
  }

  protected encerrar(confirmar: boolean): void {
    if (!confirmar) {
      void this.executar(() => this.dupla.encerrar());
      return;
    }
    this.alerta.confirmar(
      'Encerrar dupla?',
      'Vocês deixam de ver o progresso um do outro. Seus registros não são apagados e dá para formar a dupla de novo depois.',
      (sim) => {
        if (sim) void this.executar(() => this.dupla.encerrar());
      },
    );
  }

  protected async compartilhar(codigo: string): Promise<void> {
    const texto = `Meu código para formarmos dupla na Dieta do My Hub: ${this.formatarCodigo(codigo)}`;
    try {
      if (navigator.share) {
        await navigator.share({ text: texto });
        return;
      }
      await navigator.clipboard.writeText(codigo);
      this.alerta.sucesso('Código copiado', 'Cole na conversa com seu par.');
    } catch {
      // Compartilhamento cancelado pelo usuário: nada a fazer.
    }
  }

  protected async salvarPreferencias(): Promise<void> {
    if (this.salvando()) return;
    this.erro.set(null);
    this.salvando.set(true);
    try {
      const res = await this.dupla.salvarPreferencias(this.prefs());
      if (!res.ok) this.erro.set(res.erro);
      else this.alerta.sucesso('Preferências salvas', 'Seu par passa a ver apenas o que você escolheu.');
    } finally {
      this.salvando.set(false);
    }
  }

  private async executar(acao: () => Promise<{ ok: boolean; erro?: string }>): Promise<boolean> {
    if (this.ocupado()) return false;
    this.erro.set(null);
    this.ocupado.set(true);
    try {
      const res = await acao();
      if (!res.ok) this.erro.set(res.erro ?? 'Não foi possível concluir.');
      return res.ok;
    } finally {
      this.ocupado.set(false);
    }
  }
}
