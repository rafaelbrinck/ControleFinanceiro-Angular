import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AlertaService } from '@app/core/services/alerta.service';
import { ClientesService } from '@app/core/services/clientes.service';
import { NegEstadoComponent } from '@app/features/negocios/components/neg-estado.component';
import { NegPageHeaderComponent } from '@app/features/negocios/components/neg-page-header.component';
import {
  errosCliente,
  mascaraCep,
  mascaraCpfCnpj,
  mascaraTelefone,
  normalizarInstagram,
  soDigitos,
} from '@app/features/negocios/utils/negocios-cadastros';
import { Cliente } from '@app/shared/models/cliente';

interface Campos {
  nome: string;
  telefone: string;
  instaUser: string;
  cpf: string;
  cep: string;
  endereco: string;
  endNumero: string;
  endComplemento: string;
  bairro: string;
  cidade: string;
  uf: string;
}

const VAZIO: Campos = {
  nome: '', telefone: '', instaUser: '', cpf: '', cep: '',
  endereco: '', endNumero: '', endComplemento: '', bairro: '', cidade: '', uf: '',
};

/** Cadastro e edição de cliente. Só o nome é obrigatório. */
@Component({
  selector: 'app-form-cliente',
  standalone: true,
  imports: [RouterLink, NegPageHeaderComponent, NegEstadoComponent],
  templateUrl: './form-cliente.component.html',
  styleUrl: './form-cliente.component.css',
})
export class FormClienteComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly clienteService = inject(ClientesService);
  private readonly alerta = inject(AlertaService);

  protected readonly id = signal<number | null>(null);
  protected readonly carregando = signal(false);
  protected readonly naoEncontrado = signal(false);
  protected readonly salvando = signal(false);
  protected readonly tentouSalvar = signal(false);
  protected readonly buscandoCep = signal(false);
  protected readonly avisoCep = signal<string | null>(null);

  protected readonly f = signal<Campos>({ ...VAZIO });
  protected readonly erros = computed(() => errosCliente(this.f()));
  protected readonly mostrarEndereco = signal(false);

  async ngOnInit(): Promise<void> {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (!id) return;
    this.id.set(id);
    this.carregando.set(true);
    const c = await this.clienteService.buscarId(id);
    this.carregando.set(false);
    if (!c) {
      this.naoEncontrado.set(true);
      return;
    }
    this.f.set({
      nome: c.nome ?? '',
      telefone: mascaraTelefone(c.telefone),
      instaUser: c.instaUser ?? '',
      cpf: mascaraCpfCnpj(c.cpf),
      cep: mascaraCep(c.cep),
      endereco: c.endereco ?? '',
      endNumero: c.endNumero != null ? String(c.endNumero) : '',
      endComplemento: c.endComplemento ?? '',
      bairro: c.bairro ?? '',
      cidade: c.cidade ?? '',
      uf: c.uf ?? '',
    });
    this.mostrarEndereco.set(!!(c.cep || c.endereco || c.cidade));
  }

  protected alterar(campo: keyof Campos, evento: Event): void {
    const input = evento.target as HTMLInputElement;
    let valor = input.value;
    if (campo === 'telefone') valor = mascaraTelefone(valor);
    else if (campo === 'cpf') valor = mascaraCpfCnpj(valor);
    else if (campo === 'cep') valor = mascaraCep(valor);
    else if (campo === 'uf') valor = valor.toUpperCase().slice(0, 2);
    if (input.value !== valor) input.value = valor;
    this.f.update((f) => ({ ...f, [campo]: valor }));
    if (campo === 'cep' && soDigitos(valor).length === 8) void this.buscarCep(soDigitos(valor));
  }

  /** Preenche rua, bairro, cidade e UF pelo CEP (ViaCEP). */
  private async buscarCep(cep: string): Promise<void> {
    this.buscandoCep.set(true);
    this.avisoCep.set(null);
    try {
      const resposta = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const dados = await resposta.json();
      if (soDigitos(this.f().cep) !== cep) return; // o CEP mudou enquanto buscava
      if (dados?.erro) {
        this.avisoCep.set('CEP não encontrado. Preencha o endereço à mão.');
        return;
      }
      this.f.update((f) => ({
        ...f,
        endereco: dados.logradouro || f.endereco,
        bairro: dados.bairro || f.bairro,
        cidade: dados.localidade || f.cidade,
        uf: dados.uf || f.uf,
      }));
      setTimeout(() => document.getElementById('endNumero')?.focus());
    } catch {
      this.avisoCep.set('Não deu para buscar o CEP agora. Preencha o endereço à mão.');
    } finally {
      this.buscandoCep.set(false);
    }
  }

  protected async salvar(): Promise<void> {
    this.tentouSalvar.set(true);
    if (Object.keys(this.erros()).length || this.salvando()) {
      if (this.erros().cep) this.mostrarEndereco.set(true);
      setTimeout(() => document.querySelector<HTMLElement>('.is-invalid')?.focus());
      return;
    }
    const f = this.f();
    // null (e não undefined) para que apagar um campo na edição apague no banco.
    const texto = (v: string) => v.trim() || null;
    const dados = {
      nome: f.nome.trim(),
      telefone: texto(f.telefone),
      instaUser: normalizarInstagram(f.instaUser) || null,
      cpf: texto(f.cpf),
      cep: soDigitos(f.cep) || null,
      endereco: texto(f.endereco),
      endNumero: texto(f.endNumero),
      endComplemento: texto(f.endComplemento),
      bairro: texto(f.bairro),
      cidade: texto(f.cidade),
      uf: texto(f.uf),
    } as unknown as Cliente;

    this.salvando.set(true);
    const id = this.id();
    const ok = id ? await this.clienteService.editar(id, dados) : await this.clienteService.insert(dados);
    this.salvando.set(false);
    if (!ok) {
      this.alerta.erro('Erro', 'Não foi possível salvar o cliente. Tente novamente.');
      return;
    }
    this.alerta.sucesso('Pronto', id ? 'Cliente atualizado.' : 'Cliente cadastrado.');
    void this.router.navigate(['/negocios/clientes']);
  }
}
