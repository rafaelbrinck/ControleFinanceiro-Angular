import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LoginService } from '@app/core/auth/services/login.service';
import { AlertaService } from '@app/core/services/alerta.service';
import { DadosEmpresaService } from '@app/core/services/dados-empresa.service';
import { OrcamentoService } from '@app/core/services/orcamento.service';
import { NegEstadoComponent } from '@app/features/negocios/components/neg-estado.component';
import { Orcamento } from '@app/shared/models/orcamento';
import { CpfPipe } from '@app/shared/pipes/cpf.pipe';
import { TelefonePipe } from '@app/shared/pipes/telefone.pipe';

/** Recibo/orçamento para o cliente: imprimir ou baixar em PDF. */
@Component({
  selector: 'app-recibo',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, DecimalPipe, RouterLink, CpfPipe, TelefonePipe, NegEstadoComponent],
  templateUrl: './recibo.component.html',
  styleUrls: ['./recibo.component.css'],
})
export class ReciboComponent implements OnInit {
  private readonly area = viewChild<ElementRef<HTMLElement>>('printArea');

  private readonly route = inject(ActivatedRoute);
  private readonly orcamentoService = inject(OrcamentoService);
  private readonly dadosEmpresaService = inject(DadosEmpresaService);
  private readonly alerta = inject(AlertaService);
  private readonly loginService = inject(LoginService);

  private readonly id = Number(this.route.snapshot.paramMap.get('id'));
  private readonly lista = toSignal(this.orcamentoService.orcamento$, { initialValue: [] as Orcamento[] });
  private readonly usuario = toSignal(this.loginService.user$);

  protected readonly empresa = this.dadosEmpresaService.empresa;
  protected readonly qrcodePix = computed(() => this.usuario()?.qrcode_pix ?? null);
  protected readonly carregando = signal(true);
  protected readonly gerandoPdf = signal(false);
  protected readonly orcamento = computed(() => this.lista().find((o) => o.id === this.id) ?? null);
  /** Pago vira recibo; o resto continua sendo orçamento. */
  protected readonly titulo = computed(() =>
    this.orcamento()?.status === 'Finalizado' ? 'Recibo' : 'Orçamento',
  );
  protected readonly subtotal = computed(() => {
    const o = this.orcamento();
    return o ? (Number(o.valor) || 0) - (Number(o.frete) || 0) + (Number(o.desconto) || 0) : 0;
  });

  async ngOnInit(): Promise<void> {
    try {
      await Promise.all([
        this.dadosEmpresaService.carregar(),
        this.orcamentoService.getOrcamentosSnapshot().length ? null : this.orcamentoService.carregarOrcamentos(),
      ]);
    } finally {
      this.carregando.set(false);
    }
  }

  protected imprimir(): void {
    window.print();
  }

  protected async baixarPdf(): Promise<void> {
    const area = this.area()?.nativeElement;
    const o = this.orcamento();
    if (!area || !o || this.gerandoPdf()) return;

    this.gerandoPdf.set(true);
    // No celular a folha é estreita: gera o PDF com a largura de uma folha A4.
    area.classList.add('modo-pdf');
    try {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
      const canvas = await html2canvas(area, { scale: 2, useCORS: true, backgroundColor: '#ffffff', windowWidth: 900 });
      const img = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const largura = pdf.internal.pageSize.getWidth();
      const alturaPagina = pdf.internal.pageSize.getHeight();
      const altura = (canvas.height * largura) / canvas.width;

      let restante = altura;
      let posicao = 0;
      pdf.addImage(img, 'PNG', 0, posicao, largura, altura);
      restante -= alturaPagina;
      while (restante > 0) {
        posicao = restante - altura;
        pdf.addPage();
        pdf.addImage(img, 'PNG', 0, posicao, largura, altura);
        restante -= alturaPagina;
      }
      pdf.save(this.dadosEmpresaService.nomeArquivoOrcamento(o.id, o.cliente?.nome));
    } catch (erro) {
      console.error('Erro ao gerar PDF:', erro);
      this.alerta.erro('Erro', 'Não foi possível gerar o PDF.');
    } finally {
      area.classList.remove('modo-pdf');
      this.gerandoPdf.set(false);
    }
  }
}
