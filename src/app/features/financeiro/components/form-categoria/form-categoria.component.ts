import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AlertaService } from '@app/core/services/alerta.service';
import { CategoriaService } from '@app/core/services/categoria.service';
import { NegEstadoComponent } from '@app/features/negocios/components/neg-estado.component';
import { NegPageHeaderComponent } from '@app/features/negocios/components/neg-page-header.component';
import { arvoreCategorias, capitalizar, normalizar } from '@app/features/negocios/utils/negocios-extrato';
import { Categoria } from '@app/shared/models/categoria';

type TipoCategoria = 'Transacao' | 'Produto';

/** Categorias do Negócios: de finanças (entradas/saídas) e de produtos, com subcategorias. */
@Component({
  selector: 'app-form-categoria',
  standalone: true,
  imports: [NegPageHeaderComponent, NegEstadoComponent],
  templateUrl: './form-categoria.component.html',
  styleUrls: ['./form-categoria.component.css'],
})
export class FormCategoriaComponent implements OnInit {
  private readonly categoriaService = inject(CategoriaService);
  private readonly alerta = inject(AlertaService);

  private readonly lista = toSignal(this.categoriaService.categorias$, { initialValue: [] as Categoria[] });

  protected readonly carregando = signal(true);
  protected readonly salvando = signal(false);
  protected readonly excluindo = signal<number | null>(null);

  protected readonly tipo = signal<TipoCategoria>('Transacao');
  protected readonly nome = signal('');
  protected readonly maeId = signal<number | null>(null);
  protected readonly erroNome = signal<string | null>(null);

  protected readonly arvore = computed(() => arvoreCategorias(this.lista(), this.tipo()));
  protected readonly total = computed(() => this.lista().filter((c) => c.tipo === this.tipo()).length);

  async ngOnInit(): Promise<void> {
    try {
      await this.categoriaService.carregarCategorias();
    } finally {
      this.carregando.set(false);
    }
  }

  protected trocarTipo(tipo: TipoCategoria): void {
    this.tipo.set(tipo);
    this.maeId.set(null);
  }

  protected async criar(): Promise<void> {
    if (this.salvando()) return;
    const nome = capitalizar(this.nome());
    if (!nome) {
      this.erroNome.set('Dê um nome para a categoria.');
      return;
    }
    const repetida = this.lista().some((c) => c.tipo === this.tipo() && normalizar(c.nome ?? '') === normalizar(nome));
    if (repetida) {
      this.erroNome.set(`Já existe uma categoria "${nome}".`);
      return;
    }
    this.erroNome.set(null);
    this.salvando.set(true);
    const ok = await this.categoriaService.inserir({ nome, tipo: this.tipo(), categoria_mae: this.maeId() });
    this.salvando.set(false);
    if (!ok) {
      this.alerta.erro('Erro', 'Não foi possível criar a categoria. Tente novamente.');
      return;
    }
    this.alerta.sucesso('Pronto', `Categoria "${nome}" criada.`);
    this.nome.set('');
    this.maeId.set(null);
  }

  protected excluir(c: Categoria, temFilhas: boolean): void {
    if (!c.id || this.excluindo()) return;
    if (temFilhas) {
      this.alerta.info('Tem subcategorias', `Exclua primeiro as subcategorias de "${c.nome}".`);
      return;
    }
    this.alerta.confirmar('Excluir categoria', `Excluir "${c.nome}"? Isso não pode ser desfeito.`, async (ok) => {
      if (!ok) return;
      this.excluindo.set(c.id!);
      const sucesso = await this.categoriaService.deletar(c.id!);
      this.excluindo.set(null);
      if (sucesso) this.alerta.sucesso('Pronto', 'Categoria excluída.');
      else this.alerta.erro('Não foi possível excluir', 'Ela pode estar em uso em transações ou produtos.');
    });
  }
}
