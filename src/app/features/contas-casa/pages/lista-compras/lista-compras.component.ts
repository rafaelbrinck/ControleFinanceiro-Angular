import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CasaEstadoComponent } from '../../components/casa-estado.component';
import { CasaPageHeaderComponent } from '../../components/casa-page-header.component';
import { AlertaService } from '@app/core/services/alerta.service';
import { FamilyService } from '../../services/family.service';
import { ListaComprasService } from '../../services/lista-compras.service';
import { ItemLista, interpretarDigitado, itemRepetido, separarLista } from '../../utils/lista-compras';

/** De quanto em quanto tempo a lista se atualiza sozinha (outra pessoa pode estar no mercado). */
const ATUALIZAR_MS = 20_000;

/** Lista de compras da família: todos os membros veem e marcam. */
@Component({
  selector: 'app-lista-compras',
  standalone: true,
  imports: [RouterLink, CasaPageHeaderComponent, CasaEstadoComponent],
  templateUrl: './lista-compras.component.html',
  styleUrl: './lista-compras.component.css',
})
export class ListaComprasComponent implements OnInit {
  private readonly service = inject(ListaComprasService);
  private readonly familia = inject(FamilyService);
  private readonly alerta = inject(AlertaService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly estado = this.service.estado;
  protected readonly nomeFamilia = computed(() => this.familia.familiaAtual()?.nome ?? '');
  protected readonly texto = signal('');
  protected readonly adicionando = signal(false);
  protected readonly ocupado = signal<string | null>(null);
  protected readonly verComprados = signal(false);

  private readonly itens = computed<ItemLista[]>(() => {
    const s = this.estado();
    return s.estado === 'pronto' ? s.itens : [];
  });
  protected readonly lista = computed(() => separarLista(this.itens()));

  ngOnInit(): void {
    void this.service.carregar();

    const aoVoltar = () => {
      if (document.visibilityState === 'visible') void this.service.carregar();
    };
    document.addEventListener('visibilitychange', aoVoltar);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && !this.ocupado() && !this.adicionando()) void this.service.carregar();
    }, ATUALIZAR_MS);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('visibilitychange', aoVoltar);
      clearInterval(timer);
    });
  }

  protected recarregar(): void {
    void this.service.carregar();
  }

  protected async adicionar(): Promise<void> {
    const { nome, quantidade } = interpretarDigitado(this.texto());
    if (!nome) return;
    const repetido = itemRepetido(this.itens(), nome);
    if (repetido) {
      this.alerta.info('Já está na lista', `"${repetido.nome}" ainda não foi comprado.`);
      return;
    }
    this.adicionando.set(true);
    const r = await this.service.adicionar(nome, quantidade);
    this.adicionando.set(false);
    if (r.ok) this.texto.set('');
    else this.alerta.erro('Não foi possível incluir', r.erro);
  }

  protected async alternar(i: ItemLista): Promise<void> {
    this.ocupado.set(i.id);
    const r = await this.service.alternar(i);
    this.ocupado.set(null);
    if (!r.ok) this.alerta.erro('Não foi possível marcar', r.erro);
  }

  protected async remover(i: ItemLista): Promise<void> {
    this.ocupado.set(i.id);
    const r = await this.service.remover(i);
    this.ocupado.set(null);
    if (!r.ok) this.alerta.erro('Não foi possível remover', r.erro);
  }

  protected limparComprados(): void {
    const n = this.lista().comprados.length;
    this.alerta.confirmar('Limpar comprados', `Tirar da lista os ${n} ${n === 1 ? 'item comprado' : 'itens comprados'}? Some para toda a família.`, async (ok) => {
      if (!ok) return;
      this.ocupado.set('limpar');
      const r = await this.service.limparComprados();
      this.ocupado.set(null);
      if (!r.ok) this.alerta.erro('Não foi possível limpar', r.erro);
    });
  }
}
