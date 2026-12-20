import { AfterViewInit, Component, ElementRef, OnDestroy, output, signal, viewChild } from '@angular/core';
import { BoletoLido, lerBoleto } from '../../utils/boleto';

interface DetectorNativo {
  detect(fonte: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
interface ConstrutorDetector {
  new (opcoes: { formats: string[] }): DetectorNativo;
  getSupportedFormats(): Promise<string[]>;
}

/**
 * Lê o código de barras do boleto (padrão ITF, 44 dígitos) pela câmera traseira,
 * ou aceita colar/digitar a linha digitável. Leitor nativo do navegador quando
 * existe; senão ZXing, carregado só nesta hora. A imagem nunca sai do aparelho.
 */
@Component({
  selector: 'app-casa-leitor-boleto',
  standalone: true,
  template: `
    <div class="camera" [class.camera--oculta]="!!falha()">
      <video #video playsinline muted autoplay aria-label="Imagem da câmera"></video>
      <div class="mira" aria-hidden="true"><span class="linha"></span></div>
      @if (iniciando()) {
        <div class="sobre"><span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Abrindo a câmera…</div>
      }
    </div>

    <p class="small text-center mt-2 mb-3" [class.text-danger]="!!falha()" [class.text-muted]="!falha()" aria-live="polite">
      {{ falha() ?? 'Deite o celular e encaixe as barras do boleto na faixa. Boa luz ajuda.' }}
    </p>

    <form (submit)="$event.preventDefault(); digitado()" novalidate autocomplete="off">
      <label class="rot" for="boletoManual">Ou cole / digite a linha digitável</label>
      <div class="d-flex gap-2">
        <input id="boletoManual" class="form-control rounded-4" inputmode="numeric" maxlength="70"
          placeholder="Números do boleto" [value]="manual()" (input)="manual.set($any($event.target).value); erroManual.set(null)" />
        <button type="submit" class="btn btn-casa rounded-4 fw-semibold px-3" [disabled]="!manual().trim()">Usar</button>
      </div>
    </form>
    @if (erroManual()) {
      <p class="small text-danger fw-semibold mt-2 mb-0" role="alert">{{ erroManual() }}</p>
    }

    <button type="button" class="btn btn-light rounded-pill fw-semibold w-100 mt-3 acao" (click)="cancelado.emit()">Voltar</button>
  `,
  styles: `
    .camera { position: relative; border-radius: 1.25rem; overflow: hidden; background: #0f172a; aspect-ratio: 4 / 3; }
    .camera--oculta { display: none; }
    video { width: 100%; height: 100%; object-fit: cover; display: block; }
    .mira { position: absolute; inset: 36% 4%; border: 3px solid rgba(255, 255, 255, 0.9); border-radius: 0.75rem;
            box-shadow: 0 0 0 999px rgba(15, 23, 42, 0.4); }
    .linha { position: absolute; left: 3%; right: 3%; top: 50%; height: 2px; background: #f87171;
             animation: varrer 1.4s ease-in-out infinite alternate; }
    @keyframes varrer { from { transform: translateY(-12px); } to { transform: translateY(12px); } }
    @media (prefers-reduced-motion: reduce) { .linha { animation: none; } }
    .sobre { position: absolute; inset: 0; display: grid; place-items: center; color: #fff; font-size: 0.9rem; }
    .rot { display: block; margin-bottom: 0.35rem; font-size: 0.8rem; font-weight: 700; color: #64748b; }
    input, button[type='submit'] { min-height: 48px; }
    .acao { min-height: 48px; }
  `,
})
export class CasaLeitorBoletoComponent implements AfterViewInit, OnDestroy {
  readonly lido = output<BoletoLido>();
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
      // Boleto tem barras finas: pede resolução alta para o leitor enxergar.
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      if (this.encerrado) return this.parar();
      const v = this.video().nativeElement;
      v.srcObject = this.stream;
      await v.play();
      this.iniciando.set(false);

      const Nativo = (window as unknown as { BarcodeDetector?: ConstrutorDetector }).BarcodeDetector;
      const suportados = Nativo ? await Nativo.getSupportedFormats().catch(() => [] as string[]) : [];
      if (Nativo && suportados.includes('itf')) this.lerNativo(new Nativo({ formats: ['itf'] }), v);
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

  protected digitado(): void {
    const r = lerBoleto(this.manual());
    if (!r.ok) {
      this.erroManual.set(r.erro);
      return;
    }
    this.concluir(r.boleto);
  }

  /** Da câmera: leitura parcial ou errada é ignorada em silêncio e o leitor continua. */
  private tentar(texto: string): void {
    const r = lerBoleto(texto);
    if (r.ok) this.concluir(r.boleto);
  }

  private lerNativo(detector: DetectorNativo, v: HTMLVideoElement): void {
    const passo = async () => {
      if (this.encerrado) return;
      try {
        for (const achado of await detector.detect(v)) {
          if (achado.rawValue) this.tentar(achado.rawValue);
          if (this.encerrado) return;
        }
      } catch {
        // quadro ainda sem imagem: tenta no próximo
      }
      if (!this.encerrado) this.timer = setTimeout(passo, 200);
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
      [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.ITF]],
      [DecodeHintType.ALLOWED_LENGTHS, [44]],
      [DecodeHintType.TRY_HARDER, true],
    ]);
    const leitor = new BrowserMultiFormatReader(dicas, { delayBetweenScanAttempts: 150 });
    const controles = await leitor.decodeFromVideoElement(v, (resultado) => {
      if (resultado && !this.encerrado) this.tentar(resultado.getText());
    });
    this.pararZxing = () => controles.stop();
    if (this.encerrado) this.parar();
  }

  private concluir(boleto: BoletoLido): void {
    if (this.encerrado) return;
    this.encerrado = true;
    this.parar();
    navigator.vibrate?.(60);
    this.lido.emit(boleto);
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
      return 'Sem permissão para usar a câmera. Libere nas configurações do celular ou cole a linha digitável.';
    }
    if (nome === 'NotFoundError' || nome === 'OverconstrainedError' || nome === 'NotSupportedError') {
      return 'Nenhuma câmera disponível neste aparelho. Cole ou digite a linha digitável.';
    }
    if (nome === 'NotReadableError') return 'A câmera está em uso por outro app. Feche-o e tente de novo.';
    return 'Não foi possível abrir a câmera. Cole ou digite a linha digitável.';
  }
}
