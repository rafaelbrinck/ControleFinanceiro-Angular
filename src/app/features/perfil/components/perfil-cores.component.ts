import { Component, computed, inject, signal } from '@angular/core';
import { AREAS_TEMA, AreaTema, COR_PADRAO, PALETA_SUGERIDA, gerarTons } from '@app/core/tema/paleta-area';
import { TemaService } from '@app/core/tema/tema.service';

const INFO: Record<AreaTema, { nome: string; icone: string }> = {
  negocios: { nome: 'Negócios', icone: 'bi-briefcase-fill' },
  casa: { nome: 'Casa', icone: 'bi-house-heart-fill' },
  veiculos: { nome: 'Veículos', icone: 'bi-car-front-fill' },
  dieta: { nome: 'Dieta', icone: 'bi-heart-pulse-fill' },
  jornada: { nome: 'Jornada', icone: 'bi-clock-history' },
};

/** Cores das áreas: a pessoa escolhe a cor de cada área (vale na hora; salva na conta e no aparelho). */
@Component({
  selector: 'app-perfil-cores',
  standalone: true,
  template: `
    <section class="pf-cartao" aria-labelledby="tituloCores">
      <h2 id="tituloCores" class="pf-secao"><i class="bi bi-palette" aria-hidden="true"></i> Cores das áreas</h2>
      <p class="small text-muted mb-2">
        Escolha a cor de cada área. Muda na hora e fica salva
        {{ tema.salvoNaConta() ? 'na sua conta, em qualquer aparelho.' : 'neste aparelho.' }}
      </p>

      <ul class="list-unstyled mb-0">
        @for (a of areas(); track a.area) {
          <li class="area">
            <button type="button" class="linha" [attr.aria-expanded]="aberta() === a.area" [attr.aria-controls]="'cores-' + a.area"
              (click)="alternar(a.area)">
              <span class="ico" [style.background]="a.tons.base"><i class="bi" [class]="a.icone" aria-hidden="true"></i></span>
              <span class="flex-grow-1 text-start">
                <span class="d-block fw-semibold">{{ a.nome }}</span>
                <small class="text-muted">{{ a.rotulo }}</small>
              </span>
              <i class="bi bi-chevron-down seta" aria-hidden="true"></i>
            </button>

            @if (aberta() === a.area) {
              <div class="painel" [id]="'cores-' + a.area">
                <div class="previa" aria-hidden="true">
                  <div class="previa-topo" [style.background]="'linear-gradient(135deg,' + a.tons.base + ',' + a.tons.segunda + ')'">
                    <i class="bi" [class]="a.icone"></i> {{ a.nome }}
                  </div>
                  <div class="previa-corpo" [style.background]="a.tons.fundo">
                    <span class="previa-btn" [style.background]="a.tons.base">Salvar</span>
                    <span class="previa-chip" [style.background]="a.tons.suave" [style.color]="a.tons.forte">Este mês</span>
                    <span class="previa-txt" [style.color]="a.tons.forte">Ver tudo</span>
                  </div>
                </div>

                <div class="grade" role="group" [attr.aria-label]="'Cor de ' + a.nome">
                  @for (p of paleta; track p.cor) {
                    <button type="button" class="bola" [style.background]="p.cor" [attr.aria-label]="p.nome"
                      [attr.aria-pressed]="a.escolhida === p.cor" (click)="escolher(a.area, p.cor)">
                      @if (a.escolhida === p.cor) { <i class="bi bi-check-lg" aria-hidden="true"></i> }
                    </button>
                  }
                </div>

                <label class="outra" [class.outra--on]="a.outra">
                  <input type="color" [value]="a.escolhida" (input)="escolher(a.area, $any($event.target).value)" />
                  <span class="fw-semibold">Outra cor</span>
                  @if (a.outra) { <i class="bi bi-check-lg ms-auto" aria-hidden="true"></i> }
                </label>

                @if (a.ajustada) {
                  <p class="aviso-cor"><i class="bi bi-info-circle me-1" aria-hidden="true"></i>Escurecemos um pouco esta cor para o texto branco continuar fácil de ler.</p>
                }

                @if (a.personalizada) {
                  <button type="button" class="btn btn-light rounded-pill fw-semibold w-100 pf-acao mt-2" (click)="tema.voltarAoPadrao(a.area)">
                    <i class="bi bi-arrow-counterclockwise me-1" aria-hidden="true"></i> Voltar ao padrão
                  </button>
                }
              </div>
            }
          </li>
        }
      </ul>

      @if (tema.temPersonalizacao()) {
        <button type="button" class="btn btn-link fw-semibold text-decoration-none w-100 pf-acao todas" (click)="tema.voltarTodas()">
          Voltar todas as áreas ao padrão
        </button>
      }
      <small class="pf-dica">Verde de pago, vermelho de vencida e laranja de aviso não mudam.</small>
    </section>
  `,
  styles: `
    .area + .area { border-top: 1px solid #f1f5f9; }
    .linha { display: flex; align-items: center; gap: .75rem; width: 100%; min-height: 56px; padding: .4rem .1rem; border: 0; background: none; color: inherit; }
    .ico { display: grid; flex: none; place-items: center; width: 40px; height: 40px; border-radius: .8rem; color: #fff; font-size: 1.1rem; }
    .seta { color: #94a3b8; transition: transform .2s; }
    [aria-expanded='true'] .seta { transform: rotate(180deg); }
    .painel { padding: .25rem 0 1rem; }
    .previa { overflow: hidden; margin-bottom: .85rem; border: 1px solid #e2e8f0; border-radius: .9rem; }
    .previa-topo { padding: .55rem .8rem; color: #fff; font-weight: 700; font-size: .9rem; }
    .previa-corpo { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; padding: .7rem .8rem; }
    .previa-btn { padding: .3rem .85rem; border-radius: 99px; color: #fff; font-weight: 700; font-size: .8rem; }
    .previa-chip { padding: .25rem .7rem; border-radius: 99px; font-weight: 600; font-size: .78rem; }
    .previa-txt { margin-left: auto; font-weight: 700; font-size: .8rem; }
    .grade { display: grid; grid-template-columns: repeat(6, 1fr); gap: .5rem; justify-items: center; }
    .bola { display: grid; place-items: center; width: 44px; height: 44px; border: 0; border-radius: 50%; color: #fff; font-size: 1.2rem; }
    .bola[aria-pressed='true'] { box-shadow: 0 0 0 3px #fff, 0 0 0 5px #334155; }
    .outra { display: flex; align-items: center; gap: .7rem; min-height: 48px; margin: .75rem 0 0; padding: .3rem .7rem; border: 1px solid #e2e8f0; border-radius: .9rem; }
    .outra--on { border-color: #334155; }
    .outra input { flex: none; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%; background: none; }
    .todas { color: var(--pf-strong, #4338ca); }
    .aviso-cor { margin: .6rem 0 0; font-size: .78rem; color: #64748b; }
  `,
})
export class PerfilCoresComponent {
  protected readonly tema = inject(TemaService);
  protected readonly paleta = PALETA_SUGERIDA;
  protected readonly aberta = signal<AreaTema | null>(null);

  protected readonly areas = computed(() => {
    const escolhas = this.tema.personalizadas();
    return AREAS_TEMA.map((area) => {
      const escolhida = escolhas[area] ?? COR_PADRAO[area];
      const tons = gerarTons(escolhida);
      const daPaleta = PALETA_SUGERIDA.find((p) => p.cor === escolhida);
      const personalizada = !!escolhas[area];
      return {
        area,
        ...INFO[area],
        escolhida,
        tons,
        personalizada,
        outra: !daPaleta,
        ajustada: tons.base !== escolhida,
        rotulo: !personalizada ? 'Cor padrão' : (daPaleta?.nome ?? 'Cor personalizada'),
      };
    });
  });

  alternar(area: AreaTema): void {
    this.aberta.update((atual) => (atual === area ? null : area));
  }

  escolher(area: AreaTema, cor: string): void {
    this.tema.definir(area, cor);
  }
}
