import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { CategoriaFamilia } from '@app/shared/models/familia';
import { CasaEstadoComponent } from '../../components/casa-estado.component';
import { CasaPageHeaderComponent } from '../../components/casa-page-header.component';
import { CasaSheetComponent } from '../../components/casa-sheet.component';
import { FamilyService } from '../../services/family.service';
import { CATEGORIA_NOME_MAX, CORES_CATEGORIA, sugestoesFaltando, validarCategoria } from '../../utils/casa-familia';

/** Categorias das contas. Todos veem; quem cria a família ou "organiza categorias" muda. */
@Component({
  selector: 'app-categorias-familia',
  standalone: true,
  imports: [RouterLink, CasaPageHeaderComponent, CasaEstadoComponent, CasaSheetComponent],
  templateUrl: './categorias-familia.component.html',
  styleUrl: './categorias-familia.component.css',
})
export class CategoriasFamiliaComponent implements OnInit {
  private readonly familyService = inject(FamilyService);
  private readonly alerta = inject(AlertaService);

  protected readonly familia = this.familyService.familiaAtual;
  protected readonly categorias = this.familyService.categorias;
  protected readonly podeMudar = this.familyService.ehAdmin;
  protected readonly carregando = this.familyService.carregando;
  protected readonly verificada = signal(false);

  protected readonly cores = CORES_CATEGORIA;
  protected readonly NOME_MAX = CATEGORIA_NOME_MAX;
  protected readonly sugestoes = computed(() => sugestoesFaltando(this.categorias()));

  /** null = fechado; 0 = nova; id = editando. */
  protected readonly aberta = signal<number | null>(null);
  protected readonly nome = signal('');
  protected readonly cor = signal<string>(CORES_CATEGORIA[0]);
  protected readonly erro = signal<string | null>(null);
  protected readonly salvando = signal(false);
  protected readonly criandoSugestao = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    await this.familyService.carregarFamiliaDoUsuario();
    this.verificada.set(true);
  }

  protected nova(): void {
    this.nome.set('');
    this.cor.set(CORES_CATEGORIA[this.categorias().length % CORES_CATEGORIA.length]);
    this.erro.set(null);
    this.aberta.set(0);
  }

  protected editar(c: CategoriaFamilia): void {
    if (!this.podeMudar()) return;
    this.nome.set(c.nome);
    this.cor.set(c.cor || CORES_CATEGORIA[0]);
    this.erro.set(null);
    this.aberta.set(c.id);
  }

  protected async salvar(): Promise<void> {
    const familia = this.familia();
    const id = this.aberta();
    if (!familia || id === null || this.salvando()) return;
    const problema = validarCategoria(this.nome(), this.categorias(), id || null);
    this.erro.set(problema);
    if (problema) return;

    const nome = this.nome().trim().replace(/\s+/g, ' ');
    this.salvando.set(true);
    try {
      const res = id
        ? await this.familyService.atualizarCategoria(id, { nome, cor: this.cor() })
        : await this.familyService.criarCategoria({ nome, cor: this.cor(), id_familia: familia.id });
      if (!res.ok) {
        this.erro.set(res.mensagem || 'Não foi possível salvar. Tente de novo.');
        return;
      }
      this.aberta.set(null);
      this.alerta.sucesso(id ? 'Categoria salva' : 'Categoria criada', `"${nome}" está pronta para usar.`);
    } finally {
      this.salvando.set(false);
    }
  }

  /** Toque numa sugestão cria a categoria na hora. */
  protected async criarSugestao(s: { nome: string; cor: string }): Promise<void> {
    const familia = this.familia();
    if (!familia || this.criandoSugestao()) return;
    this.criandoSugestao.set(s.nome);
    try {
      const res = await this.familyService.criarCategoria({ nome: s.nome, cor: s.cor, id_familia: familia.id });
      if (!res.ok) this.alerta.erro('Não foi possível criar', res.mensagem || 'Tente de novo em instantes.');
    } finally {
      this.criandoSugestao.set(null);
    }
  }

  protected excluir(): void {
    const id = this.aberta();
    const c = this.categorias().find((x) => x.id === id);
    if (!c) return;
    this.alerta.confirmar('Excluir categoria', `Excluir "${c.nome}"? Se alguma conta usa essa categoria, o banco não deixa excluir.`, async (ok) => {
      if (!ok) return;
      const res = await this.familyService.removerCategoria(c.id);
      if (!res.ok) {
        this.alerta.erro('Não foi possível excluir', 'Há contas usando essa categoria. Mude a categoria delas antes, ou só renomeie esta.');
        return;
      }
      this.aberta.set(null);
      this.alerta.sucesso('Categoria excluída', `"${c.nome}" saiu da lista.`);
    });
  }
}
