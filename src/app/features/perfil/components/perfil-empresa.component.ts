import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgxMaskDirective } from 'ngx-mask';
import { AlertaService } from '@app/core/services/alerta.service';
import { DadosEmpresaService } from '@app/core/services/dados-empresa.service';

type Campo = 'nome' | 'razao_social' | 'cnpj' | 'email_contato' | 'telefone_contato' | 'slogan' | 'endereco_completo';

/** Dados da empresa (usados em Negócios: orçamentos, recibos e extrato). */
@Component({
  selector: 'app-perfil-empresa',
  standalone: true,
  imports: [ReactiveFormsModule, NgxMaskDirective],
  template: `
    <form class="pf-cartao d-flex flex-column gap-3" [formGroup]="form" (ngSubmit)="salvar()" novalidate>
      <h2 class="pf-secao mb-0"><i class="bi bi-building" aria-hidden="true"></i> Dados da empresa</h2>
      <p class="small text-muted mb-0">Aparecem nos orçamentos e recibos do módulo Negócios.</p>

      @for (c of campos; track c.chave) {
        <div>
          <label class="pf-rotulo" [for]="'emp-' + c.chave">
            {{ c.rotulo }} @if (c.opcional) { <span class="fw-normal text-muted">(opcional)</span> }
          </label>
          @if (c.chave === 'endereco_completo') {
            <textarea class="form-control pf-campo" rows="3" [id]="'emp-' + c.chave" [formControlName]="c.chave"
              [placeholder]="c.exemplo" [class.is-invalid]="invalido(c.chave)"></textarea>
          } @else if (c.mascara) {
            <input class="form-control pf-campo" [id]="'emp-' + c.chave" [formControlName]="c.chave" [type]="c.tipo"
              [attr.inputmode]="c.teclado" [mask]="c.mascara" [dropSpecialCharacters]="false"
              [placeholder]="c.exemplo" [class.is-invalid]="invalido(c.chave)" />
          } @else {
            <input class="form-control pf-campo" [id]="'emp-' + c.chave" [formControlName]="c.chave" [type]="c.tipo"
              [attr.inputmode]="c.teclado" [placeholder]="c.exemplo" [class.is-invalid]="invalido(c.chave)" />
          }
          @if (invalido(c.chave)) {
            <small class="pf-dica text-danger">{{ c.chave === 'email_contato' ? 'Confira o e-mail.' : 'Preencha este campo.' }}</small>
          }
        </div>
      }

      <button type="submit" class="btn btn-pf rounded-pill fw-bold pf-acao" [disabled]="salvando() || carregando()">
        @if (salvando()) {
          <span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> Salvando…
        } @else {
          {{ onboarding() ? 'Salvar e ir para Negócios' : 'Salvar empresa' }}
        }
      </button>
    </form>
  `,
})
export class PerfilEmpresaComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly alerta = inject(AlertaService);
  private readonly empresas = inject(DadosEmpresaService);

  readonly onboarding = input(false);
  readonly salvo = output<void>();

  readonly carregando = this.empresas.carregando;
  readonly salvando = signal(false);

  readonly campos: ReadonlyArray<{
    chave: Campo;
    rotulo: string;
    exemplo: string;
    tipo: string;
    teclado?: string;
    mascara?: string;
    opcional?: boolean;
  }> = [
    { chave: 'nome', rotulo: 'Nome fantasia', exemplo: 'Ex.: Doces da Ana', tipo: 'text' },
    { chave: 'razao_social', rotulo: 'Razão social', exemplo: 'Como está no CNPJ', tipo: 'text' },
    { chave: 'cnpj', rotulo: 'CNPJ', exemplo: '00.000.000/0000-00', tipo: 'text', teclado: 'numeric', mascara: '00.000.000/0000-00' },
    { chave: 'email_contato', rotulo: 'E-mail de contato', exemplo: 'contato@empresa.com', tipo: 'email', teclado: 'email' },
    { chave: 'telefone_contato', rotulo: 'Telefone / WhatsApp', exemplo: '(00) 00000-0000', tipo: 'tel', teclado: 'tel', mascara: '(00) 00000-0000' },
    { chave: 'slogan', rotulo: 'Slogan', exemplo: 'Uma frase curta', tipo: 'text', opcional: true },
    { chave: 'endereco_completo', rotulo: 'Endereço completo', exemplo: 'Rua, número, bairro, cidade', tipo: 'text' },
  ];

  readonly form = this.fb.nonNullable.group({
    nome: ['', Validators.required],
    razao_social: ['', Validators.required],
    cnpj: ['', Validators.required],
    email_contato: ['', [Validators.required, Validators.email]],
    telefone_contato: ['', Validators.required],
    slogan: [''],
    endereco_completo: ['', Validators.required],
  });

  async ngOnInit(): Promise<void> {
    const e = await this.empresas.carregar();
    this.form.reset({
      nome: e?.nome ?? '',
      razao_social: e?.razao_social ?? '',
      cnpj: e?.cnpj ?? '',
      email_contato: e?.email_contato ?? '',
      telefone_contato: e?.telefone_contato ?? '',
      slogan: e?.slogan ?? '',
      endereco_completo: e?.endereco_completo ?? '',
    });
  }

  invalido(c: Campo): boolean {
    const ctrl = this.form.controls[c];
    return ctrl.invalid && ctrl.touched;
  }

  async salvar(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.alerta.info('Faltam dados', 'Preencha os campos marcados em vermelho.');
      return;
    }
    this.salvando.set(true);
    try {
      const salvo = await this.empresas.salvar(this.form.getRawValue());
      if (!salvo) {
        this.alerta.erro('Erro', 'Não foi possível salvar os dados da empresa. Tente de novo.');
        return;
      }
      this.alerta.sucesso('Pronto', 'Dados da empresa salvos.');
      this.salvo.emit();
    } finally {
      this.salvando.set(false);
    }
  }
}
