import {
  Component,
  DestroyRef,
  OnInit,
  ViewChild,
} from '@angular/core';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterOutlet,
} from '@angular/router';
import { CommonModule } from '@angular/common';
import { LoginService } from '@app/core/auth/services/login.service';
import { UserLogado } from '@app/shared/models/user';
import { AlertaComponent } from '@app/shared/components/alerta/alerta.component';
import { AlertaService } from '@app/core/services/alerta.service';
import { OrcamentoService } from '@app/core/services/orcamento.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AtualizacaoAppService } from '@app/core/services/atualizacao-app.service';
import { AvisoAtualizacaoComponent } from '@app/shared/components/aviso-atualizacao/aviso-atualizacao.component';
import { unlockUi } from '@app/shared/utils/ui-lock';

declare var bootstrap: any;

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, CommonModule, AlertaComponent, AvisoAtualizacaoComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent implements OnInit {
  title = 'My Hub';
  usuario: UserLogado | undefined;
  validaNavBar = true;

  @ViewChild('alertaGlobal', { static: false })
  alertaGlobal!: AlertaComponent;

  constructor(
    public router: Router,
    private loginService: LoginService,
    private alertaService: AlertaService,
    private orcamentoService: OrcamentoService,
    private atualizacaoApp: AtualizacaoAppService,
    private destroyRef: DestroyRef,
  ) {}

  ngAfterViewInit(): void {
    this.alertaService.registrar(this.alertaGlobal);
  }

  async ngOnInit(): Promise<void> {
    // PWA: atualização silenciosa (aplicada na próxima troca de tela).
    this.atualizacaoApp.iniciar();

    // ✅ Restaura sessão se existir ao carregar o app
    await this.loginService.restaurarSessao();
    this.loginService.user$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => {
        this.usuario = user;
      });

    // ✅ Detecta troca de rota e atualiza apenas a navbar
    this.router.events
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (event instanceof NavigationEnd) {
          const url = event.urlAfterRedirects.split('?')[0] ?? '';
          this.validaNavBar = this.deveExibirNavGlobal(url);
          unlockUi();
        }
      });
  }

  /** Navbar global só em telas avulsas (ex.: perfil). Hub e módulos usam shell próprio. */
  private deveExibirNavGlobal(url: string): boolean {
    if (url.includes('login') || url === '/hub' || url.startsWith('/hub/')) {
      return false;
    }
    const modulos = [
      '/negocios',
      '/contas-casa',
      '/veiculos',
      '/jornada',
      '/dieta',
    ];
    return !modulos.some(
      (prefix) => url === prefix || url.startsWith(`${prefix}/`),
    );
  }

  async logout() {
    await this.loginService.logout();
    this.usuario = undefined;
    this.orcamentoService.limparOrcamento();
    this.router.navigate(['/login']);
  }

  get estaLogado(): boolean {
    return !!this.usuario;
  }

  fecharNavbar() {
    const navbar = document.getElementById('mainNavbar');
    if (navbar?.classList.contains('show')) {
      const bsCollapse = new bootstrap.Collapse(navbar, {
        toggle: false,
      });
      bsCollapse.hide();
    }
  }
}
