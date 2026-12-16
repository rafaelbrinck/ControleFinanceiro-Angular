import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LoginService } from '@app/core/auth/services/login.service';
import { AlertaService } from '@app/core/services/alerta.service';
import { MembroFamiliaDetalhado, UsuarioFamilia } from '@app/shared/models/familia';
import { CasaEstadoComponent } from '../../components/casa-estado.component';
import { CasaPageHeaderComponent } from '../../components/casa-page-header.component';
import { CasaSheetComponent } from '../../components/casa-sheet.component';
import { FamilyService } from '../../services/family.service';
import { nomeDoMembro } from '../../utils/casa-contas';
import { PapelMembro, ROTULO_PAPEL, iniciais, limparUsuario, ordenarMembros, papelDoMembro } from '../../utils/casa-familia';

type Painel = { modo: 'convidar' } | { modo: 'membro'; id: number };

/** Quem mora junto. Todos veem; só quem criou a família adiciona/remove (igual ao banco). */
@Component({
  selector: 'app-membros-familia',
  standalone: true,
  imports: [RouterLink, CasaPageHeaderComponent, CasaEstadoComponent, CasaSheetComponent],
  templateUrl: './membros-familia.component.html',
  styleUrl: './membros-familia.component.css',
})
export class MembrosFamiliaComponent implements OnInit {
  private readonly familyService = inject(FamilyService);
  private readonly alerta = inject(AlertaService);
  private readonly login = inject(LoginService);

  protected readonly familia = this.familyService.familiaAtual;
  protected readonly carregando = this.familyService.carregando;
  protected readonly podeGerenciar = this.familyService.ehTitular;
  protected readonly verificada = signal(false);

  protected readonly painel = signal<Painel | null>(null);
  protected readonly busca = signal('');
  protected readonly buscando = signal(false);
  protected readonly encontrado = signal<UsuarioFamilia | null>(null);
  protected readonly naoAchou = signal(false);
  protected readonly organizaCategorias = signal(false);
  protected readonly salvando = signal(false);

  protected readonly nome = nomeDoMembro;
  protected readonly iniciais = iniciais;
  protected readonly rotuloPapel = ROTULO_PAPEL;
  private readonly eu = this.login.getUserLogado();

  protected readonly membros = computed(() =>
    ordenarMembros(this.familyService.membros(), this.familia()?.adm_id, this.eu, (m) => nomeDoMembro(m)),
  );
  protected readonly titular = computed(() => this.membros().find((m) => m.id_membro === this.familia()?.adm_id) ?? null);
  protected readonly membroAberto = computed(() => {
    const p = this.painel();
    return p?.modo === 'membro' ? (this.membros().find((m) => m.id === p.id) ?? null) : null;
  });

  async ngOnInit(): Promise<void> {
    await this.familyService.carregarFamiliaDoUsuario();
    this.verificada.set(true);
  }

  protected papel(m: MembroFamiliaDetalhado): PapelMembro {
    return papelDoMembro(m, this.familia()?.adm_id);
  }

  protected souEu(m: MembroFamiliaDetalhado): boolean {
    return !!this.eu && m.id_membro === this.eu;
  }

  protected tocar(m: MembroFamiliaDetalhado): void {
    if (!this.podeGerenciar() || this.papel(m) === 'titular') return;
    this.painel.set({ modo: 'membro', id: m.id });
  }

  protected convidar(): void {
    this.busca.set('');
    this.encontrado.set(null);
    this.naoAchou.set(false);
    this.organizaCategorias.set(false);
    this.painel.set({ modo: 'convidar' });
  }

  protected async buscar(): Promise<void> {
    const termo = limparUsuario(this.busca());
    if (!termo || this.buscando()) return;
    this.buscando.set(true);
    this.encontrado.set(null);
    this.naoAchou.set(false);
    try {
      const user = await this.familyService.buscarUsuarioPorUsername(termo);
      this.encontrado.set(user);
      this.naoAchou.set(!user);
    } finally {
      this.buscando.set(false);
    }
  }

  protected jaEhMembro(u: UsuarioFamilia): boolean {
    return this.membros().some((m) => m.id_membro === u.id);
  }

  protected async adicionar(): Promise<void> {
    const familia = this.familia();
    const user = this.encontrado();
    if (!familia || !user?.id || this.salvando()) return;
    this.salvando.set(true);
    try {
      const res = await this.familyService.adicionarMembro({
        id_familia: familia.id,
        id_membro: user.id,
        role: this.organizaCategorias() ? 'admin' : 'membro',
      });
      if (!res.ok) {
        this.alerta.erro('Não foi possível adicionar', res.mensagem || 'Tente de novo em instantes.');
        return;
      }
      this.painel.set(null);
      this.alerta.sucesso('Pessoa adicionada', `${user.nome || user.username} agora faz parte da família.`);
    } finally {
      this.salvando.set(false);
    }
  }

  protected async alternarCategorias(m: MembroFamiliaDetalhado): Promise<void> {
    if (this.salvando()) return;
    this.salvando.set(true);
    try {
      const res = await this.familyService.atualizarMembro(m.id, { role: m.role === 'admin' ? 'membro' : 'admin' });
      if (!res.ok) this.alerta.erro('Não foi possível mudar', res.mensagem || 'Tente de novo em instantes.');
    } finally {
      this.salvando.set(false);
    }
  }

  protected remover(m: MembroFamiliaDetalhado): void {
    const nome = nomeDoMembro(m);
    this.alerta.confirmar(
      'Remover da família',
      `${nome} deixa de ver as contas da casa. O que já foi pago por ${nome} continua no histórico.`,
      async (ok) => {
        if (!ok) return;
        const res = await this.familyService.removerMembro(m.id);
        if (!res.ok) {
          this.alerta.erro('Não foi possível remover', res.mensagem || 'Tente de novo em instantes.');
          return;
        }
        this.painel.set(null);
        this.alerta.sucesso('Pessoa removida', `${nome} saiu da família.`);
      },
    );
  }
}
