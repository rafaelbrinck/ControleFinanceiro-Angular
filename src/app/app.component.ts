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
  RouterLinkActive,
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
import { deveExibirNavGlobal } from '@app/core/layout/nav-global';

declare var bootstrap: any;

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, CommonModule, AlertaComponent, AvisoAtualizacaoComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent implements OnInit {
  title = 'My Hub';
  usuario: UserLogado | undefined;
  /** Barra global (topo + abas do celular). Começa escondida: só aparece quando a tela atual pede. */
  validaNavBar = false;

  @ViewChild('alertaGlobal', { static: false })
  alertaGlobal!: AlertaComponent;

  constructor(
    public router: Router,
    private loginService: LoginService,
    private alertaService: AlertaService,
    private orcamentoService: OrcamentoService,
    private atualizacaoApp: AtualizacaoAppService,
    private destroyRef: DestroyRef,
  ) {
    // Vigia a navegação desde já. Antes isto ficava depois do restaurarSessao():
    // a primeira navegação (ao abrir o app) terminava antes de alguém escutar,
    // e a barra global ficava por cima do Hub até a próxima troca de tela.
    this.router.events
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (event instanceof NavigationEnd) {
          this.validaNavBar = deveExibirNavGlobal(event.urlAfterRedirects);
          unlockUi();
        }
      });
  }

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
