import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { CasaEstadoComponent } from '../../components/casa-estado.component';
import { CasaPageHeaderComponent } from '../../components/casa-page-header.component';
import { CasaLeitorQrComponent } from '../../components/leitor-qr/leitor-qr.component';
import { ListaComprasService } from '../../services/lista-compras.service';
import { NotasFiscaisService } from '../../services/notas-fiscais.service';
import { ItemLista } from '../../utils/lista-compras';
import { NotaLida, descreverQuantidadeNota, formatarReais, sugerirMarcacoes } from '../../utils/nota-fiscal';

type Etapa = { etapa: 'camera' } | { etapa: 'buscando' } | { etapa: 'erro'; erro: string } | { etapa: 'conferir'; nota: NotaLida };

/** Ler a NFC-e pelo QR, conferir os produtos e salvar no histórico da família. */
@Component({
  selector: 'app-ler-nota',
  standalone: true,
  imports: [RouterLink, CasaLeitorQrComponent, CasaPageHeaderComponent, CasaEstadoComponent],
  templateUrl: './ler-nota.component.html',
  styleUrl: './ler-nota.component.css',
})
export class LerNotaComponent implements OnInit {
  private readonly notas = inject(NotasFiscaisService);
  private readonly lista = inject(ListaComprasService);
  private readonly alerta = inject(AlertaService);
  private readonly router = inject(Router);

  protected readonly estado = signal<Etapa>({ etapa: 'camera' });
  protected readonly marcados = signal<ReadonlySet<string>>(new Set());
  protected readonly verProdutos = signal(false);
  protected readonly salvando = signal(false);

  protected readonly reais = formatarReais;
  protected readonly qtd = descreverQuantidadeNota;

  protected readonly nota = computed(() => {
    const e = this.estado();
    return e.etapa === 'conferir' ? e.nota : null;
  });

  private readonly pendentes = computed<ItemLista[]>(() => {
    const s = this.lista.estado();
    return s.estado === 'pronto' ? s.itens.filter((i) => !i.comprado) : [];
  });

  /** Itens da lista ainda não comprados; os que vieram na nota primeiro. */
  protected readonly daLista = computed(() => {
    const n = this.nota();
    if (!n) return [];
    const sugestoes = sugerirMarcacoes(this.pendentes(), n.itens);
    return this.pendentes()
      .map((item) => {
        const i = sugestoes.get(item.id);
        return { item, veioComo: i === undefined ? null : n.itens[i].nome };
      })
      .sort((a, b) => Number(!!b.veioComo) - Number(!!a.veioComo));
  });

  protected readonly dataNota = computed(() => {
    const n = this.nota();
    if (!n) return '';
    return new Date(n.emitidaEm).toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  });

  ngOnInit(): void {
    if (this.lista.estado().estado !== 'pronto') void this.lista.carregar();
  }

  protected async lido(p: string): Promise<void> {
    this.estado.set({ etapa: 'buscando' });
    const r = await this.notas.ler(p);
    if (!r.ok) {
      this.estado.set({ etapa: 'erro', erro: r.erro });
      return;
    }
    this.estado.set({ etapa: 'conferir', nota: r.nota });
    const sugestoes = sugerirMarcacoes(this.pendentes(), r.nota.itens);
    this.marcados.set(new Set(sugestoes.keys()));
  }

  protected lerOutra(): void {
    this.verProdutos.set(false);
    this.estado.set({ etapa: 'camera' });
  }

  protected alternar(id: string): void {
    const s = new Set(this.marcados());
    if (s.has(id)) s.delete(id);
    else s.add(id);
    this.marcados.set(s);
  }

  protected async salvar(): Promise<void> {
    const n = this.nota();
    if (!n || this.salvando()) return;
    this.salvando.set(true);
    const marcar = [...this.marcados()];
    const r = await this.notas.registrar(n, marcar);
    this.salvando.set(false);
    if (!r.ok) {
      this.alerta.erro('Não foi possível salvar', r.erro);
      return;
    }
    void this.lista.carregar();
    const extra = marcar.length ? ` ${marcar.length} ${marcar.length === 1 ? 'item marcado' : 'itens marcados'} na lista.` : '';
    this.alerta.sucesso('Nota salva', `${n.itens.length} produtos de ${n.mercado}.${extra}`);
    void this.router.navigate(['/contas-casa/compras/notas']);
  }
}
