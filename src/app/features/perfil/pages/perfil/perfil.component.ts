import { Component, DestroyRef, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LoginService } from '@app/core/auth/services/login.service';
import { AlertaService } from '@app/core/services/alerta.service';
import { PerfilService } from '@app/core/services/perfil.service';
import { PerfilEmpresaComponent } from '../../components/perfil-empresa.component';
import { PerfilPixComponent } from '../../components/perfil-pix.component';
import { PerfilCoresComponent } from '../../components/perfil-cores.component';
import {
  NOME_MAX,
  iniciais,
  itensDoPerfil,
  limparNome,
  percentualCompleto,
  textoMembroDesde,
  validarImagem,
  validarNome,
} from '../../utils/perfil-utils';

type AbaPerfil = 'pessoal' | 'empresa';

/** Meu perfil: foto, nome, Pix, cores das áreas, empresa e conta. */
@Component({
  selector: 'app-perfil',
  standalone: true,
  imports: [FormsModule, RouterLink, PerfilPixComponent, PerfilCoresComponent, PerfilEmpresaComponent],
  templateUrl: './perfil.component.html',
  styleUrls: ['./perfil.component.css'],
})
export class PerfilComponent implements OnInit, OnDestroy {
  private readonly loginService = inject(LoginService);
  private readonly perfil = inject(PerfilService);
  private readonly alerta = inject(AlertaService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly usuario = toSignal(this.loginService.user$, { initialValue: undefined });
  readonly abaAtiva = signal<AbaPerfil>('pessoal');
  readonly onboarding = signal(false);
  readonly membroDesde = signal<string | null>(null);

  // Foto
  readonly fotoNova = signal<File | null>(null);
  readonly fotoPreview = signal<string | null>(null);
  readonly fotoQuebrada = signal(false);
  readonly salvandoFoto = signal(false);

  // Nome
  readonly nome = signal('');
  readonly salvandoNome = signal(false);
  readonly nomeMax = NOME_MAX;

  readonly saindo = signal(false);

  readonly fotoAtual = computed(() => this.fotoPreview() ?? (this.fotoQuebrada() ? null : this.usuario()?.logo || null));
  readonly iniciais = computed(() => iniciais(this.usuario()?.nome || this.usuario()?.username));
  readonly nomeExibido = computed(() => this.usuario()?.nome?.trim() || 'Seu nome');
  readonly nomeMudou = computed(() => limparNome(this.nome()) !== (this.usuario()?.nome?.trim() ?? ''));
  readonly erroNome = computed(() => (this.nomeMudou() ? validarNome(this.nome()) : null));
  readonly itens = computed(() => itensDoPerfil(this.usuario()));
  readonly percentual = computed(() => percentualCompleto(this.itens()));

  constructor() {
    // Quando o cadastro chega/muda, o campo de nome acompanha (se não estiver sendo editado).
    let ultimoNome: string | undefined;
    effect(() => {
      const n = this.usuario()?.nome?.trim() ?? '';
      if (n !== ultimoNome) {
        ultimoNome = n;
        this.nome.set(n);
        this.fotoQuebrada.set(false);
      }
    });
  }

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.abaAtiva.set(params.get('aba') === 'empresa' ? 'empresa' : 'pessoal');
      this.onboarding.set(params.get('onboarding') === '1');
    });
    void this.loginService.getUser();
    void this.perfil.contaCriadaEm().then((iso) => this.membroDesde.set(textoMembroDesde(iso)));
  }

  ngOnDestroy(): void {
    this.limparPreview();
  }

  selecionarAba(aba: AbaPerfil): void {
    this.abaAtiva.set(aba);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { aba }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  // ── Foto ──────────────────────────────────────────────

  escolherFoto(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const arquivo = campo.files?.[0];
    campo.value = '';
    if (!arquivo) return;
    const erro = validarImagem(arquivo);
    if (erro) {
      this.alerta.info('Imagem', erro);
      return;
    }
    this.limparPreview();
    this.fotoNova.set(arquivo);
    this.fotoPreview.set(URL.createObjectURL(arquivo));
  }

  cancelarFoto(): void {
    this.limparPreview();
  }

  async salvarFoto(): Promise<void> {
    const arquivo = this.fotoNova();
    if (!arquivo || this.salvandoFoto()) return;
    this.salvandoFoto.set(true);
    try {
      const url = await this.perfil.salvarFoto(arquivo);
      if (!url) {
        this.alerta.erro('Erro', 'Não foi possível salvar a foto. Se for foto do iPhone (HEIC), tente um print dela.');
        return;
      }
      this.limparPreview();
      this.alerta.sucesso('Pronto', 'Foto atualizada!');
    } finally {
      this.salvandoFoto.set(false);
    }
  }

  removerFoto(): void {
    this.alerta.confirmar('Remover foto', 'Sua foto sai do perfil e no lugar aparecem suas iniciais. Remover?', async (ok) => {
      if (!ok) return;
      if (await this.perfil.removerFoto()) this.alerta.sucesso('Removida', 'Foto removida.');
      else this.alerta.erro('Erro', 'Não foi possível remover a foto. Tente de novo.');
    });
  }

  private limparPreview(): void {
    const url = this.fotoPreview();
    if (url) URL.revokeObjectURL(url);
    this.fotoPreview.set(null);
    this.fotoNova.set(null);
  }

  // ── Nome ──────────────────────────────────────────────

  async salvarNome(): Promise<void> {
    if (!this.nomeMudou() || this.salvandoNome()) return;
    const erro = validarNome(this.nome());
    if (erro) {
      this.alerta.info('Nome', erro);
      return;
    }
    this.salvandoNome.set(true);
    try {
      if (await this.perfil.salvarNome(this.nome())) this.alerta.sucesso('Pronto', 'Nome atualizado.');
      else this.alerta.erro('Erro', 'Não foi possível salvar o nome. Tente de novo.');
    } finally {
      this.salvandoNome.set(false);
    }
  }

  desfazerNome(): void {
    this.nome.set(this.usuario()?.nome?.trim() ?? '');
  }

  // ── Conta ─────────────────────────────────────────────

  async empresaSalva(): Promise<void> {
    if (this.onboarding()) await this.router.navigate(['/negocios']);
  }

  async sair(): Promise<void> {
    if (this.saindo()) return;
    this.saindo.set(true);
    try {
      await this.loginService.logout();
      await this.router.navigate(['/login']);
    } finally {
      this.saindo.set(false);
    }
  }
}
