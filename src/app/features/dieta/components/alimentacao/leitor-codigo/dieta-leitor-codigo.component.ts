import { AfterViewInit, Component, ElementRef, OnDestroy, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { codigoBarrasValido, normalizarCodigoBarras } from '../../../utils/dieta-codigo-barras';

interface DetectorNativo {
  detect(fonte: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
interface ConstrutorDetector {
  new (opcoes: { formats: string[] }): DetectorNativo;
  getSupportedFormats(): Promise<string[]>;
}

const FORMATOS = ['ean_13', 'ean_8', 'upc_a'];

/**
 * Lê código de barras pela câmera traseira. Usa o leitor nativo do navegador
 * quando existe (Android/Chrome); senão carrega a biblioteca ZXing só nesta hora.
 * A imagem da câmera nunca sai do aparelho.
 */
@Component({
  selector: 'app-dieta-leitor-codigo',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="leitor">
      <div class="camera" [class.camera--oculta]="!!falha()">
        <video #video playsinline muted autoplay aria-label="Imagem da câmera"></video>
        <div class="mira" aria-hidden="true"><span class="linha"></span></div>
        @if (iniciando()) {
          <div class="sobre"><span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Abrindo a câmera…</div>
        }
      </div>

      <p class="small text-center mt-2 mb-3" [class.text-danger]="!!falha()" [class.text-muted]="!falha()" aria-live="polite">
        {{ falha() ?? 'Aponte para o código de barras da embalagem.' }}
      </p>

      <form class="d-flex gap-2 mb-3" (ngSubmit)="digitado()" novalidate autocomplete="off">
        <input class="form-control rounded-4" name="codigoManual" inputmode="numeric" maxlength="14"
               placeholder="Ou digite os números" aria-label="Digitar código de barras"
               [ngModel]="manual()" (ngModelChange)="manual.set($event)" />
        <button type="submit" class="btn btn-success rounded-pill fw-semibold px-3">Buscar</button>
      </form>
      @if (erroManual()) {
        <p class="small text-danger mt-n2 mb-3">{{ erroManual() }}</p>
      }

      <button type="button" class="btn btn-light rounded-pill fw-semibold w-100 acao" (click)="cancelado.emit()">Voltar</button>
    </div>
  `,
  styles: `
    .camera { position: relative; border-radius: 1.25rem; overflow: hidden; background: #0f172a; aspect-ratio: 4 / 3; }
    .camera--oculta { display: none; }
    video { width: 100%; height: 100%; object-fit: cover; display: block; }
    .mira { position: absolute; inset: 25% 10%; border: 3px solid rgba(255, 255, 255, 0.9); border-radius: 1rem;
            box-shadow: 0 0 0 999px rgba(15, 23, 42, 0.35); }
    .linha { position: absolute; left: 6%; right: 6%; top: 50%; height: 2px; background: #f87171;
             animation: varrer 1.6s ease-in-out infinite alternate; }
    @keyframes varrer { from { transform: translateY(-30px); } to { transform: translateY(30px); } }
    @media (prefers-reduced-motion: reduce) { .linha { animation: none; } }
    .sobre { position: absolute; inset: 0; display: grid; place-items: center; color: #fff; font-size: 0.9rem; }
    .acao { min-height: 48px; }
  `,
})
export class DietaLeitorCodigoComponent implements AfterViewInit, OnDestroy {
  readonly lido = output<string>();
  readonly cancelado = output<void>();

  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');

  protected readonly iniciando = signal(true);
  protected readonly falha = signal<string | null>(null);
  protected readonly manual = signal('');
  protected readonly erroManual = signal<string | null>(null);

  private stream: MediaStream | null = null;
  private pararZxing: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private encerrado = false;

  async ngAfterViewInit(): Promise<void> {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('sem câmera', 'NotSupportedError');
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (this.encerrado) return this.parar();
      const v = this.video().nativeElement;
      v.srcObject = this.stream;
      await v.play();
      this.iniciando.set(false);

      const Nativo = (window as unknown as { BarcodeDetector?: ConstrutorDetector }).BarcodeDetector;
      const suportados = Nativo ? await Nativo.getSupportedFormats().catch(() => [] as string[]) : [];
      if (Nativo && FORMATOS.some((f) => suportados.includes(f))) {
        this.lerNativo(new Nativo({ formats: FORMATOS.filter((f) => suportados.includes(f)) }), v);
      } else {
        await this.lerZxing(v);
      }
    } catch (e) {
      this.iniciando.set(false);
      this.falha.set(this.mensagem(e));
      this.parar();
    }
  }

  ngOnDestroy(): void {
    this.encerrado = true;
    this.parar();
  }

  protected digitado(): void {
    const c = normalizarCodigoBarras(this.manual());
    if (!codigoBarrasValido(c)) {
      this.erroManual.set('Código inválido. Confira os números abaixo das barras (8 ou 13 dígitos).');
      return;
    }
    this.erroManual.set(null);
    this.concluir(c);
  }

  private lerNativo(detector: DetectorNativo, v: HTMLVideoElement): void {
    const passo = async () => {
      if (this.encerrado) return;
      try {
        const achados = await detector.detect(v);
        const valido = achados.map((a) => normalizarCodigoBarras(a.rawValue)).find(codigoBarrasValido);
        if (valido) return this.concluir(valido);
      } catch {
        // quadro ainda sem imagem: tenta no próximo
      }
      this.timer = setTimeout(passo, 200);
    };
    void passo();
  }

  private async lerZxing(v: HTMLVideoElement): Promise<void> {
    const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
      import('@zxing/browser'),
      import('@zxing/library'),
    ]);
    if (this.encerrado) return;
    const dicas = new Map<number, unknown>([
      [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A]],
      [DecodeHintType.TRY_HARDER, true],
    ]);
    const leitor = new BrowserMultiFormatReader(dicas, { delayBetweenScanAttempts: 150 });
    const controles = await leitor.decodeFromVideoElement(v, (resultado) => {
      const c = resultado ? normalizarCodigoBarras(resultado.getText()) : '';
      if (c && codigoBarrasValido(c)) this.concluir(c);
    });
    this.pararZxing = () => controles.stop();
    if (this.encerrado) this.parar();
  }

  private concluir(codigo: string): void {
    if (this.encerrado) return;
    this.encerrado = true;
    this.parar();
    navigator.vibrate?.(60);
    this.lido.emit(codigo);
  }

  private parar(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pararZxing?.();
    this.pararZxing = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  private mensagem(e: unknown): string {
    const nome = (e as { name?: string })?.name ?? '';
    if (nome === 'NotAllowedError' || nome === 'SecurityError') {
      return 'Sem permissão para usar a câmera. Libere nas configurações do celular ou digite os números.';
    }
    if (nome === 'NotFoundError' || nome === 'OverconstrainedError' || nome === 'NotSupportedError') {
      return 'Nenhuma câmera disponível neste aparelho. Digite os números do código.';
    }
    if (nome === 'NotReadableError') return 'A câmera está em uso por outro app. Feche-o e tente de novo.';
    return 'Não foi possível abrir a câmera. Digite os números do código.';
  }
}
