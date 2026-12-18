import { Component, inject, input, signal } from '@angular/core';
import { AlertaService } from '@app/core/services/alerta.service';
import { PerfilService } from '@app/core/services/perfil.service';
import { validarImagem } from '../utils/perfil-utils';

/** QR Code do Pix para receber (usado no acerto da Casa e nos recibos). */
@Component({
  selector: 'app-perfil-pix',
  standalone: true,
  template: `
    <section class="pf-cartao" aria-labelledby="tituloPix">
      <h2 id="tituloPix" class="pf-secao"><i class="bi bi-qr-code" aria-hidden="true"></i> Pix para receber</h2>
      <div class="d-flex gap-3 align-items-center">
        <div class="qr" [class.qr--vazio]="!qr()">
          @if (qr(); as url) {
            <img [src]="url" alt="Seu QR Code do Pix" width="96" height="96" />
          } @else {
            <i class="bi bi-qr-code" aria-hidden="true"></i>
          }
        </div>
        <p class="small text-muted mb-0 flex-grow-1">
          @if (qr()) {
            Este QR aparece no acerto de contas da <strong>Casa</strong> e nos <strong>recibos</strong> de Negócios.
          } @else {
            Envie o QR Code do seu Pix (print do app do banco). Ele aparece no acerto de contas da Casa e nos recibos.
          }
        </p>
      </div>
      <div class="d-flex gap-2 mt-3">
        <label class="btn btn-light rounded-pill fw-semibold flex-fill pf-acao d-flex align-items-center justify-content-center mb-0"
          [class.disabled]="ocupado()">
          <input type="file" accept="image/*" hidden (change)="escolher($event)" [disabled]="ocupado()" />
          @if (ocupado()) {
            <span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span> Enviando…
          } @else {
            <i class="bi bi-upload me-2" aria-hidden="true"></i> {{ qr() ? 'Trocar QR Code' : 'Enviar QR Code' }}
          }
        </label>
        @if (qr()) {
          <button type="button" class="btn btn-link text-danger fw-semibold text-decoration-none pf-acao" (click)="remover()" [disabled]="ocupado()">
            Remover
          </button>
        }
      </div>
    </section>
  `,
  styles: `
    .qr {
      display: grid; flex: none; place-items: center; width: 96px; height: 96px; overflow: hidden;
      border: 1px solid #e2e8f0; border-radius: 0.9rem; background: #fff;
    }
    .qr img { width: 100%; height: 100%; object-fit: contain; }
    .qr--vazio { border-style: dashed; background: var(--pf-soft, #eef2ff); font-size: 2.2rem; color: #a5b4fc; }
  `,
})
export class PerfilPixComponent {
  private readonly perfil = inject(PerfilService);
  private readonly alerta = inject(AlertaService);

  readonly qr = input<string | null>(null);
  readonly ocupado = signal(false);

  async escolher(evento: Event): Promise<void> {
    const campo = evento.target as HTMLInputElement;
    const arquivo = campo.files?.[0];
    campo.value = '';
    if (!arquivo) return;
    const erro = validarImagem(arquivo);
    if (erro) {
      this.alerta.info('Imagem', erro);
      return;
    }
    this.ocupado.set(true);
    try {
      const url = await this.perfil.salvarQrPix(arquivo);
      if (url) this.alerta.sucesso('Pronto', 'QR Code do Pix salvo.');
      else this.alerta.erro('Erro', 'Não foi possível salvar o QR Code. Tente um print em PNG ou JPG.');
    } finally {
      this.ocupado.set(false);
    }
  }

  remover(): void {
    this.alerta.confirmar('Remover QR Code', 'O QR Code do Pix deixa de aparecer na Casa e nos recibos. Remover?', async (ok) => {
      if (!ok) return;
      this.ocupado.set(true);
      try {
        if (await this.perfil.removerQrPix()) this.alerta.sucesso('Removido', 'QR Code do Pix removido.');
        else this.alerta.erro('Erro', 'Não foi possível remover. Tente de novo.');
      } finally {
        this.ocupado.set(false);
      }
    });
  }
}
