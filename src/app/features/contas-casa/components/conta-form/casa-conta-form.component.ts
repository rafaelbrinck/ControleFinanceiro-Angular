import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { AlertaService } from '@app/core/services/alerta.service';
import { ContaDetalhada } from '@app/shared/models/conta';
import { CategoriaFamilia } from '@app/shared/models/familia';
import { BillsService } from '../../services/bills.service';
import { FamilyService } from '../../services/family.service';
import {
  ContaFormulario,
  DESCRICAO_MAX,
  PARCELAS_MAX,
  PARCELAS_MIN,
  TipoConta,
  adicionarMeses,
  formatarValorCampo,
  montarContas,
  nomeDoMembro,
  validarConta,
  valorDosDigitos,
  vencimentoPadrao,
} from '../../utils/casa-contas';
import { MesRef, dataLocal, formatarReais } from '../../utils/casa-mes';

/** Nova conta / editar conta. Vai dentro de um <app-casa-sheet>. */
@Component({
  selector: 'app-casa-conta-form',
  standalone: true,
  templateUrl: './casa-conta-form.component.html',
  styleUrl: './casa-conta-form.component.css',
})
export class CasaContaFormComponent implements OnInit {
  private readonly bills = inject(BillsService);
  private readonly familia = inject(FamilyService);
  private readonly alerta = inject(AlertaService);

  readonly conta = input<ContaDetalhada | null>(null);
  readonly idFamilia = input.required<number>();
  readonly categorias = input.required<readonly CategoriaFamilia[]>();
  readonly mesRef = input.required<MesRef>();
  readonly salvo = output<void>();
  readonly cancelado = output<void>();

  protected readonly membros = this.familia.membros;
  protected readonly nome = nomeDoMembro;
  protected readonly reais = formatarReais;
  protected readonly DESCRICAO_MAX = DESCRICAO_MAX;
  protected readonly tipos: { valor: TipoConta; rotulo: string }[] = [
    { valor: 'unica', rotulo: 'Só este mês' },
    { valor: 'fixa', rotulo: 'Todo mês' },
    { valor: 'parcelada', rotulo: 'Parcelada' },
  ];

  protected readonly valor = signal(0);
  protected readonly valorTexto = signal('');
  protected readonly descricao = signal('');
  protected readonly vencimento = signal('');
  protected readonly idCategoria = signal<number | null>(null);
  protected readonly tipo = signal<TipoConta>('unica');
  protected readonly parcelas = signal(2);
  protected readonly pago = signal(false);
  protected readonly pagoPor = signal<number | null>(null);
  protected readonly salvando = signal(false);
  protected readonly erro = signal<string | null>(null);

  protected readonly editando = computed(() => !!this.conta()?.id);

  private readonly formulario = computed<ContaFormulario>(() => ({
    descricao: this.descricao(),
    valor: this.valor(),
    vencimento: this.vencimento(),
    idCategoria: this.idCategoria(),
    tipo: this.tipo(),
    parcelas: this.parcelas(),
    pago: this.pago(),
    pagoPor: this.pagoPor(),
  }));

  /** "3 × R$ 100,00 = R$ 300,00 · última em fev/2027" */
  protected readonly resumoParcelas = computed(() => {
    const n = this.parcelas();
    if (this.tipo() !== 'parcelada' || this.editando() || !this.valor() || !this.vencimento()) return '';
    const ultima = dataLocal(adicionarMeses(this.vencimento(), n - 1));
    const quando = ultima ? ultima.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace(' de ', '/').replace('.', '') : '';
    return `${n} × ${this.reais(this.valor())} = ${this.reais(this.valor() * n)} · última em ${quando}`;
  });

  ngOnInit(): void {
    const c = this.conta();
    if (c) {
      this.definirValor(Number(c.valor) || 0);
      this.descricao.set(c.descricao ?? '');
      this.vencimento.set(String(c.data_vencimento).slice(0, 10));
      this.idCategoria.set(Number(c.id_categoria) || null);
      this.tipo.set(c.is_fixa ? 'fixa' : 'unica');
      this.pago.set(!!c.pago);
      this.pagoPor.set(c.pago_por != null ? Number(c.pago_por) : null);
      return;
    }
    this.vencimento.set(vencimentoPadrao(this.mesRef()));
    const primeira = this.categorias()[0];
    this.idCategoria.set(primeira ? Number(primeira.id) : null);
  }

  protected digitarValor(texto: string): void {
    this.definirValor(valorDosDigitos(texto));
  }

  private definirValor(v: number): void {
    this.valor.set(v);
    this.valorTexto.set(formatarValorCampo(v));
  }

  protected mudarParcelas(delta: number): void {
    this.parcelas.update((n) => Math.min(PARCELAS_MAX, Math.max(PARCELAS_MIN, n + delta)));
  }

  protected alternarPago(): void {
    const novo = !this.pago();
    this.pago.set(novo);
    if (!novo) this.pagoPor.set(null);
    else if (!this.pagoPor()) this.pagoPor.set(this.familia.membroLogado()?.id ?? null);
  }

  /** Fixa só vale para conta única; parcelada nunca é fixa. */
  protected alternarFixa(): void {
    this.tipo.set(this.tipo() === 'fixa' ? 'unica' : 'fixa');
  }

  protected async salvar(): Promise<void> {
    const f = this.formulario();
    const problema = validarConta(f, this.editando());
    this.erro.set(problema);
    if (problema || this.salvando()) return;

    this.salvando.set(true);
    try {
      const c = this.conta();
      if (c?.id) {
        const ok = await this.bills.atualizar(c.id, {
          descricao: f.descricao.trim(),
          valor: Math.round(f.valor * 100) / 100,
          data_vencimento: f.vencimento,
          id_categoria: Number(f.idCategoria),
          pago: f.pago,
          pago_por: f.pago ? f.pagoPor : null,
          is_fixa: f.tipo === 'fixa',
        });
        if (!ok) {
          this.alerta.erro('Não foi possível salvar', 'Confira a internet e tente de novo.');
          return;
        }
        this.alerta.sucesso('Conta atualizada', `"${f.descricao.trim()}" foi salva.`);
      } else {
        const membro = await this.familia.obterMembroLogado();
        if (!membro) {
          this.alerta.erro('Não foi possível salvar', 'Não encontramos o seu vínculo com a família.');
          return;
        }
        const linhas = montarContas(f, { idFamilia: this.idFamilia(), idCriador: membro.id }, () => crypto.randomUUID());
        const criadas = await this.bills.criar(linhas);
        if (!criadas.length) {
          this.alerta.erro('Não foi possível salvar', 'Confira a internet e tente de novo.');
          return;
        }
        this.alerta.sucesso(
          criadas.length > 1 ? 'Parcelas criadas' : 'Conta criada',
          criadas.length > 1 ? `${criadas.length} parcelas de "${f.descricao.trim()}".` : `"${f.descricao.trim()}" foi adicionada.`,
        );
      }
      this.salvo.emit();
    } finally {
      this.salvando.set(false);
    }
  }
}
