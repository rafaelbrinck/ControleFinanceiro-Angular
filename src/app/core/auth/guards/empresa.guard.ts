import { Injectable } from '@angular/core';
import { CanActivate, Router, UrlTree } from '@angular/router';
import { DadosEmpresaService } from '@app/core/services/dados-empresa.service';

/**
 * Manda para o cadastro da empresa só quando o banco CONFIRMA que não há
 * empresa. Se a consulta falhar (rede, sessão renovando), tenta de novo e,
 * persistindo a falha, deixa entrar: os dados continuam protegidos pelo RLS.
 */
@Injectable({
  providedIn: 'root',
})
export class EmpresaGuard implements CanActivate {
  constructor(
    private dadosEmpresaService: DadosEmpresaService,
    private router: Router,
  ) {}

  async canActivate(): Promise<boolean | UrlTree> {
    await this.dadosEmpresaService.carregar();
    if (this.dadosEmpresaService.temEmpresa()) return true;

    if (this.dadosEmpresaService.falhou()) {
      await this.dadosEmpresaService.carregar(true);
      if (this.dadosEmpresaService.temEmpresa() || this.dadosEmpresaService.falhou()) return true;
    }

    return this.router.parseUrl('/perfil?aba=empresa&onboarding=1');
  }
}
