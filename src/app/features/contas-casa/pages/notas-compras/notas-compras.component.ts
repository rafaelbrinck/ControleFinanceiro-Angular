import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CasaEstadoComponent } from '../../components/casa-estado.component';
import { CasaPageHeaderComponent } from '../../components/casa-page-header.component';
import { AlertaService } from '@app/core/services/alerta.service';
import { CompraRegistrada, ItemCompra, NotasFiscaisService } from '../../services/notas-fiscais.service';
import { descreverQuantidadeNota, formatarReais } from '../../utils/nota-fiscal';

type Estado =
  | { estado: 'carregando' }
  | { estado: 'erro'; erro: string; semFamilia?: boolean }
  | { estado: 'pronto'; notas: CompraRegistrada[] };

type Aberta = { id: string; itens: ItemCompra[] | null; erro?: string };

const FUSO = 'America/Sao_Paulo';

/** Histórico das notas de compra da família, com o gasto do mês. */
@Component({
  selector: 'app-notas-compras',
  standalone: true,
  imports: [RouterLink, CasaPageHeaderComponent, CasaEstadoComponent],
  template: `
    <div class="casa-pagina">
      <app-casa-page-header titulo="Notas de compra" icone="bi-receipt" subtitulo="Cupons do mercado lidos pela família" />

      @switch (estado().estado) {
        @case ('carregando') {
          <div class="cartao p-3"><app-casa-estado [linhas]="4" /></div>
        }
        @case ('erro') {
          @if ($any(estado()).semFamilia) {
            <app-casa-estado estado="vazio" icone="bi-people" titulo="Primeiro, a família" [mensagem]="$any(estado()).erro">
              <a class="btn btn-casa rounded-pill fw-bold px-4" routerLink="/contas-casa">Ir para o Início</a>
            </app-casa-estado>
          } @else {
            <app-casa-estado estado="erro" [mensagem]="$any(estado()).erro" (tentarNovamente)="carregar()" />
          }
        }
        @default {
          <section class="cartao p-3 mb-3 d-flex flex-row align-items-center gap-3">
            <div class="flex-grow-1">
              <small class="text-muted fw-semibold">Neste mês</small>
              <p class="mes mb-0">{{ reais(mes().total) }}</p>
              <small class="text-muted">{{ mes().notas }} {{ mes().notas === 1 ? 'nota' : 'notas' }}</small>
            </div>
            <a class="btn btn-casa rounded-pill fw-bold px-3 acao d-inline-flex align-items-center" routerLink="/contas-casa/compras/nota">
              <i class="bi bi-qr-code-scan me-1" aria-hidden="true"></i> Ler nota
            </a>
          </section>

          @if (!notas().length) {
            <app-casa-estado estado="vazio" icone="bi-receipt" titulo="Nenhuma nota ainda"
              mensagem="Leia o QR Code do cupom do mercado para guardar o que foi comprado e quanto custou." />
          }

          <ul class="list-unstyled d-flex flex-column gap-2 mb-0">
            @for (n of notas(); track n.id) {
              <li class="cartao">
                <button type="button" class="nota" (click)="abrir(n.id)" [attr.aria-expanded]="aberta()?.id === n.id">
                  <span class="min-w-0 flex-grow-1 text-start">
                    <span class="d-block fw-semibold text-dark text-truncate">{{ n.mercado }}</span>
                    <small class="text-muted">{{ data(n.emitida_em) }} · {{ n.qtd_itens }} produtos</small>
                  </span>
                  <span class="fw-bold text-dark">{{ reais(n.valor_pago ?? n.total) }}</span>
                  <i class="bi text-muted" [class.bi-chevron-down]="aberta()?.id !== n.id" [class.bi-chevron-up]="aberta()?.id === n.id" aria-hidden="true"></i>
                </button>
                @if (aberta(); as a) {
                  @if (a.id === n.id) {
                    <div class="px-3 pb-3">
                      @if (a.erro) {
                        <p class="small text-danger mb-2">{{ a.erro }}</p>
                      } @else if (!a.itens) {
                        <p class="small text-muted mb-2"><span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>Carregando produtos…</p>
                      } @else {
                        <ul class="list-unstyled itens mb-2">
                          @for (i of a.itens; track i.ordem) {
                            <li><span class="flex-grow-1 min-w-0">{{ i.nome }} <small class="text-muted">· {{ quantidade(i) }}</small></span><span>{{ reais(i.valor_total) }}</span></li>
                          }
                        </ul>
                      }
                      <button type="button" class="btn btn-link text-danger btn-sm p-0 fw-semibold text-decoration-none" (click)="remover(n)">Apagar esta nota</button>
                    </div>
                  }
                }
              </li>
            }
          </ul>
        }
      }
    </div>
  `,
  styles: `
    .cartao { border-radius: 1.1rem; background: #fff; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05), 0 6px 18px rgba(15, 23, 42, 0.05); }
    .mes { font-size: 1.5rem; font-weight: 800; }
    .acao { min-height: 48px; }
    .nota { display: flex; align-items: center; gap: 0.75rem; width: 100%; min-height: 64px; padding: 0.6rem 0.9rem; border: 0; background: transparent; }
    .itens { font-size: 0.85rem; }
    .itens li { display: flex; gap: 0.5rem; padding: 0.35rem 0; border-top: 1px solid #f1f5f9; }
  `,
})
export class NotasComprasComponent implements OnInit {
  private readonly service = inject(NotasFiscaisService);
  private readonly alerta = inject(AlertaService);

  protected readonly estado = signal<Estado>({ estado: 'carregando' });
  protected readonly aberta = signal<Aberta | null>(null);
  protected readonly reais = formatarReais;

  protected readonly notas = computed(() => {
    const s = this.estado();
    return s.estado === 'pronto' ? s.notas : [];
  });

  protected readonly mes = computed(() => {
    const chave = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: FUSO, month: '2-digit', year: 'numeric' });
    const atual = chave(new Date().toISOString());
    const doMes = this.notas().filter((n) => chave(n.emitida_em) === atual);
    return { notas: doMes.length, total: doMes.reduce((s, n) => s + Number(n.valor_pago ?? n.total), 0) };
  });

  ngOnInit(): void {
    void this.carregar();
  }

  protected async carregar(): Promise<void> {
    this.estado.set({ estado: 'carregando' });
    const r = await this.service.listar();
    this.estado.set(r.ok ? { estado: 'pronto', notas: r.notas } : { estado: 'erro', erro: r.erro, semFamilia: r.semFamilia });
  }

  protected data(iso: string): string {
    return new Date(iso).toLocaleString('pt-BR', { timeZone: FUSO, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  protected readonly quantidade = descreverQuantidadeNota;

  protected async abrir(id: string): Promise<void> {
    if (this.aberta()?.id === id) {
      this.aberta.set(null);
      return;
    }
    this.aberta.set({ id, itens: null });
    const r = await this.service.itens(id);
    if (this.aberta()?.id !== id) return;
    this.aberta.set(r.ok ? { id, itens: r.itens } : { id, itens: null, erro: r.erro });
  }

  protected remover(n: CompraRegistrada): void {
    this.alerta.confirmar('Apagar nota', `Apagar a nota de ${n.mercado} (${this.reais(n.valor_pago ?? n.total)})? Some para toda a família.`, async (ok) => {
      if (!ok) return;
      const r = await this.service.remover(n.id);
      if (!r.ok) {
        this.alerta.erro('Não foi possível apagar', r.erro);
        return;
      }
      this.aberta.set(null);
      await this.carregar();
    });
  }
}
