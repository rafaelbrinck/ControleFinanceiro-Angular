import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LoginService } from '@app/core/auth/services/login.service';
import { JornadaService } from '@app/core/services/jornada.service';
import { BillsService } from '@app/features/contas-casa/services/bills.service';
import { FamilyService } from '@app/features/contas-casa/services/family.service';
import { DietaGamificacaoService } from '@app/features/dieta/services/dieta-gamificacao.service';
import { VeiculosService } from '@app/features/veiculos/services/veiculos.service';
import {
  resumoContas,
  resumoDieta,
  resumoJornada,
  resumoVeiculos,
  saudacaoPorHora,
} from '../../utils/hub-resumos';

type ChaveModulo = 'negocios' | 'casa' | 'veiculos' | 'jornada' | 'dieta';

interface ModuloHub {
  chave: ChaveModulo;
  titulo: string;
  descricao: string;
  icone: string;
  rota: string;
}

/** Estado da informação viva de cada card. */
type Info = { estado: 'carregando' } | { estado: 'pronto'; texto: string } | { estado: 'vazio' };

const fmtData = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

@Component({
  selector: 'app-hub',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './hub.component.html',
  styleUrl: './hub.component.scss',
})
export class HubComponent implements OnInit {
  private readonly loginService = inject(LoginService);
  private readonly router = inject(Router);
  private readonly jornada = inject(JornadaService);
  private readonly familia = inject(FamilyService);
  private readonly contas = inject(BillsService);
  private readonly veiculos = inject(VeiculosService);
  private readonly dieta = inject(DietaGamificacaoService);

  protected readonly nome = signal('');
  protected readonly foto = signal<string | null>(null);
  protected readonly saindo = signal(false);

  protected readonly saudacao = computed(() => {
    const n = this.nome();
    return n ? `${saudacaoPorHora()}, ${n}` : saudacaoPorHora();
  });
  protected readonly hoje = (() => {
    const t = fmtData.format(new Date());
    return t.charAt(0).toUpperCase() + t.slice(1);
  })();
  protected readonly inicial = computed(() => (this.nome().charAt(0) || '?').toUpperCase());

  protected readonly modulos: readonly ModuloHub[] = [
    { chave: 'negocios', titulo: 'Negócios', descricao: 'Financeiro, produtos, clientes e orçamentos', icone: 'bi-briefcase-fill', rota: '/negocios' },
    { chave: 'casa', titulo: 'Casa', descricao: 'Contas da família e rateio', icone: 'bi-house-heart-fill', rota: '/contas-casa' },
    { chave: 'veiculos', titulo: 'Veículos', descricao: 'Abastecimentos e manutenções', icone: 'bi-car-front-fill', rota: '/veiculos' },
    { chave: 'jornada', titulo: 'Jornada', descricao: 'Ponto e horas trabalhadas', icone: 'bi-clock-history', rota: '/jornada' },
    { chave: 'dieta', titulo: 'Dieta', descricao: 'Peso, treinos, refeições e conquistas', icone: 'bi-heart-pulse-fill', rota: '/dieta' },
  ];

  protected readonly info = signal<Record<ChaveModulo, Info>>({
    negocios: { estado: 'vazio' },
    casa: { estado: 'carregando' },
    veiculos: { estado: 'carregando' },
    jornada: { estado: 'carregando' },
    dieta: { estado: 'carregando' },
  });

  async ngOnInit(): Promise<void> {
    void this.carregarUsuario();
    // Cada card carrega por conta própria; falha em um não afeta os outros.
    void this.preencher('jornada', async () => {
      await this.jornada.carregarRegistros();
      return resumoJornada(this.jornada.getRegistrosSnapshot());
    });
    void this.preencher('casa', async () => {
      const f = await this.familia.carregarFamiliaDoUsuario();
      if (!f) return null;
      const agora = new Date();
      return resumoContas(await this.contas.buscarPorMes(f.id, agora.getMonth() + 1, agora.getFullYear()));
    });
    void this.preencher('veiculos', async () => {
      const lista = await this.veiculos.carregarVeiculos();
      return resumoVeiculos(lista.map((v) => v.nome));
    });
    void this.preencher('dieta', async () => {
      await this.dieta.resumo.carregar();
      const r = this.dieta.resumo.estado().dados;
      if (!r) return null;
      return resumoDieta(r.progresso.atual?.nivel ?? null, r.progresso.atual?.nome ?? null, r.xpSemana);
    });
  }

  protected async sair(): Promise<void> {
    if (this.saindo()) return;
    this.saindo.set(true);
    try {
      await this.loginService.logout();
      await this.router.navigate(['/login']);
    } finally {
      this.saindo.set(false);
    }
  }

  private async carregarUsuario(): Promise<void> {
    const user = await this.loginService.getUser();
    const nome = user?.nome?.trim() || user?.username?.trim();
    if (nome) this.nome.set(nome.split(' ')[0]!);
    if (user?.logo) this.foto.set(user.logo);
  }

  private async preencher(chave: ChaveModulo, carregar: () => Promise<string | null>): Promise<void> {
    let proximo: Info;
    try {
      const texto = await carregar();
      proximo = texto ? { estado: 'pronto', texto } : { estado: 'vazio' };
    } catch (e) {
      console.error(`Hub: resumo de ${chave} indisponível`, e);
      proximo = { estado: 'vazio' };
    }
    this.info.update((atual) => ({ ...atual, [chave]: proximo }));
  }
}
