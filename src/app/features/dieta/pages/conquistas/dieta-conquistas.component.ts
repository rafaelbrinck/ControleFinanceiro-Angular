import { Component, OnInit, computed, inject } from '@angular/core';
import { ConquistaCatalogo } from '@app/shared/models/dieta';
import { DietaNivelCardComponent } from '../../components/dashboard/nivel-card/dieta-nivel-card.component';
import { DietaEmptyStateComponent } from '../../components/empty-state/dieta-empty-state.component';
import { DietaIconeComponent } from '../../components/icone/dieta-icone.component';
import { DietaPageHeaderComponent } from '../../components/page-header/dieta-page-header.component';
import { DietaSecaoEstadoComponent } from '../../components/secao-estado/dieta-secao-estado.component';
import { DietaConquistasService } from '../../services/dieta-conquistas.service';
import { DietaGamificacaoService } from '../../services/dieta-gamificacao.service';
import { formatarInteiro } from '../../utils/dieta-datas';

const CATEGORIAS: Record<string, { titulo: string; icone: string; ordem: number }> = {
  peso: { titulo: 'Peso', icone: 'bi-speedometer', ordem: 1 },
  exercicio: { titulo: 'Exercícios', icone: 'bi-lightning-charge', ordem: 2 },
  alimentacao: { titulo: 'Alimentação', icone: 'bi-egg-fried', ordem: 3 },
  agua: { titulo: 'Hidratação', icone: 'bi-droplet-fill', ordem: 4 },
  sequencia: { titulo: 'Sequência', icone: 'bi-fire', ordem: 5 },
  metas: { titulo: 'Metas', icone: 'bi-bullseye', ordem: 6 },
};
const OUTRAS = { titulo: 'Outras', icone: 'bi-stars', ordem: 99 };

export interface GrupoConquistas {
  chave: string;
  titulo: string;
  icone: string;
  desbloqueadas: number;
  itens: ConquistaCatalogo[];
}

/** Agrupa por categoria (ordem fixa), mantendo a ordem de XP dentro de cada grupo. Exportado para testes. */
export function agruparConquistas(lista: ConquistaCatalogo[]): GrupoConquistas[] {
  const mapa = new Map<string, GrupoConquistas & { ordem: number }>();
  for (const c of lista) {
    const chave = (c.categoria ?? '').trim().toLowerCase();
    const def = CATEGORIAS[chave] ?? OUTRAS;
    const k = CATEGORIAS[chave] ? chave : 'outras';
    let g = mapa.get(k);
    if (!g) {
      g = { chave: k, titulo: def.titulo, icone: def.icone, ordem: def.ordem, desbloqueadas: 0, itens: [] };
      mapa.set(k, g);
    }
    g.itens.push(c);
    if (c.desbloqueada_em) g.desbloqueadas++;
  }
  return [...mapa.values()].sort((a, b) => a.ordem - b.ordem).map(({ ordem: _o, ...g }) => g);
}

const fmtData = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });

/** Conquistas — catálogo com status, nível e XP. Somente leitura (o desbloqueio é feito no banco). */
@Component({
  selector: 'app-dieta-conquistas',
  standalone: true,
  imports: [
    DietaPageHeaderComponent,
    DietaEmptyStateComponent,
    DietaSecaoEstadoComponent,
    DietaIconeComponent,
    DietaNivelCardComponent,
  ],
  templateUrl: './dieta-conquistas.component.html',
  styleUrl: './dieta-conquistas.component.scss',
})
export class DietaConquistasComponent implements OnInit {
  private readonly conquistasService = inject(DietaConquistasService);
  private readonly gamificacaoService = inject(DietaGamificacaoService);

  readonly catalogo = this.conquistasService.catalogo.estado;
  readonly gamificacao = this.gamificacaoService.resumo.estado;

  readonly lista = computed(() => this.catalogo().dados ?? []);
  readonly grupos = computed(() => agruparConquistas(this.lista()));
  readonly total = computed(() => this.lista().length);
  readonly desbloqueadas = computed(() => this.lista().filter((c) => c.desbloqueada_em).length);
  readonly percentual = computed(() =>
    this.total() ? Math.round((this.desbloqueadas() / this.total()) * 100) : 0,
  );
  readonly xpConquistas = computed(() =>
    this.lista()
      .filter((c) => c.desbloqueada_em)
      .reduce((s, c) => s + (Number(c.xp_recompensa) || 0), 0),
  );

  protected readonly fmt = formatarInteiro;

  ngOnInit(): void {
    void this.conquistasService.catalogo.carregar();
    void this.gamificacaoService.resumo.carregar();
  }

  recarregarCatalogo(): void {
    void this.conquistasService.catalogo.carregar(true);
  }

  recarregarGamificacao(): void {
    void this.gamificacaoService.resumo.carregar(true);
  }

  dataDesbloqueio(iso: string): string {
    return fmtData.format(new Date(iso));
  }
}
