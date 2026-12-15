import { AfterViewInit, Component, ElementRef, OnDestroy, output, signal, viewChild } from '@angular/core';
import { parametroDoQr } from '../../utils/nota-fiscal';

interface DetectorNativo {
  detect(fonte: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
interface ConstrutorDetector {
  new (opcoes: { formats: string[] }): DetectorNativo;
  getSupportedFormats(): Promise<string[]>;
}

/**
 * Lê o QR Code da nota fiscal pela câmera traseira (leitor nativo do navegador
 * ou ZXing, carregado só nesta hora). Também aceita colar o link.
 * A imagem da câmera nunca sai do aparelho; só o texto do QR é usado.
 */
@Component({
  selector: 'app-casa-leitor-qr',
  standalone: true,
  template: `
    <div class="camera" [class.camera--oculta]="!!falha()">
      <video #video playsinline muted autoplay aria-label="Imagem da câmera"></video>
      <div class="mira" aria-hidden="true"></div>
      @if (iniciando()) {
        <div class="sobre"><span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Abrindo a câmera…</div>
      }
    </div>

    <p class="small text-center mt-2 mb-3" [class.text-danger]="!!falha() || !!aviso()" [class.text-muted]="!falha() && !aviso()" aria-live="polite">
      {{ falha() ?? aviso() ?? 'Aponte para o QR Code no fim do cupom. Estique bem o papel.' }}
    </p>

    <form class="d-flex gap-2" (submit)="$event.preventDefault(); colado()">
      <input type="url" class="form-control rounded-4" placeholder="Ou cole o link do QR" aria-label="Link do QR Code da nota"
        maxlength="400" autocomplete="off" [value]="manual()" (input)="manual.set($any($event.target).value)" />
      <button type="submit" class="btn btn-primary rounded-4 fw-semibold px-3" [disabled]="!manual().trim()">Ler</button>
    </form>
  `,
  styles: `
    .camera { position: relative; border-radius: 1.25rem; overflow: hidden; background: #0f172a; aspect-ratio: 1; max-height: 60vh; margin-inline: auto; }
    .camera--oculta { display: none; }
    video { width: 100%; height: 100%; object-fit: cover; display: block; }
    .mira { position: absolute; inset: 15%; border: 3px solid rgba(255, 255, 255, 0.9); border-radius: 1rem;
            box-shadow: 0 0 0 999px rgba(15, 23, 42, 0.35); }
    .sobre { position: absolute; inset: 0; display: grid; place-items: center; color: #fff; font-size: 0.9rem; }
    input, button { min-height: 48px; }
  `,
})
export class CasaLeitorQrComponent implements AfterViewInit, OnDestroy {
  /** Parâmetro "p" do QR, já validado (NFC-e do RS). */
  readonly lido = output<string>();

  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');

  protected readonly iniciando = signal(true);
  protected readonly falha = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);
  protected readonly manual = signal('');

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
      if (Nativo && suportados.includes('qr_code')) this.lerNativo(new Nativo({ formats: ['qr_code'] }), v);
      else await this.lerZxing(v);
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

  protected colado(): void {
    const r = parametroDoQr(this.manual());
    if (!r.ok) {
      this.aviso.set(r.erro);
      return;
    }
    this.concluir(r.p);
  }

  /** Texto vindo da câmera: se não for nota válida, avisa e continua lendo. */
  private tentar(texto: string): void {
    const r = parametroDoQr(texto);
    if (r.ok) this.concluir(r.p);
    else this.aviso.set(r.erro);
  }

  private lerNativo(detector: DetectorNativo, v: HTMLVideoElement): void {
    const passo = async () => {
      if (this.encerrado) return;
      try {
        const achado = (await detector.detect(v))[0];
        if (achado?.rawValue) this.tentar(achado.rawValue);
      } catch {
        // quadro ainda sem imagem: tenta no próximo
      }
      if (!this.encerrado) this.timer = setTimeout(passo, 250);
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
      [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE]],
      [DecodeHintType.TRY_HARDER, true],
    ]);
    const leitor = new BrowserMultiFormatReader(dicas, { delayBetweenScanAttempts: 200 });
    const controles = await leitor.decodeFromVideoElement(v, (resultado) => {
      if (resultado && !this.encerrado) this.tentar(resultado.getText());
    });
    this.pararZxing = () => controles.stop();
    if (this.encerrado) this.parar();
  }

  private concluir(p: string): void {
    if (this.encerrado) return;
    this.encerrado = true;
    this.parar();
    navigator.vibrate?.(60);
    this.lido.emit(p);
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
      return 'Sem permissão para usar a câmera. Libere nas configurações do celular ou cole o link do QR.';
    }
    if (nome === 'NotFoundError' || nome === 'OverconstrainedError' || nome === 'NotSupportedError') {
      return 'Nenhuma câmera disponível neste aparelho. Cole o link do QR abaixo.';
    }
    if (nome === 'NotReadableError') return 'A câmera está em uso por outro app. Feche-o e tente de novo.';
    return 'Não foi possível abrir a câmera. Cole o link do QR abaixo.';
  }
}
