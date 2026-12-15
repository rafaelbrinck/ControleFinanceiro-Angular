// src/app/services/produtos.service.ts

import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, firstValueFrom } from 'rxjs';
import { LoginService } from '@app/core/auth/services/login.service';
import { Produto } from '@app/shared/models/produto';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { AlertaService } from '@app/core/services/alerta.service';
import { CategoriaService } from './categoria.service';
import { VariacoesService } from './variacoes.service';

@Injectable({
  providedIn: 'root',
})
export class ProdutosService {
  private produtosSubject = new BehaviorSubject<Produto[]>([]);
  public produtos$: Observable<Produto[]> = this.produtosSubject.asObservable();

  constructor(
    private loginService: LoginService,
    private alertaService: AlertaService,
    private categoriaService: CategoriaService,
    private variacaoService: VariacoesService,
  ) {}

  async carregarProdutos() {
    const userId = this.loginService.getUserLogado();
    if (!userId) {
      this.produtosSubject.next([]);
      return;
    }

    const { data, error } = await supabase
      .from('produtos')
      .select('*')
      .eq('idUser', userId)
      .order('nome', { ascending: true });

    if (error) {
      console.error('Erro ao carregar produtos:', error.message);
      return;
    }
    if (!data) {
      this.produtosSubject.next([]);
      return;
    }

    // Carrega categorias e anexa aos produtos
    await this.categoriaService.carregarCategorias();
    const categorias = await firstValueFrom(this.categoriaService.categorias$);
    data.forEach((produto) => {
      const categoria = categorias.find((cat) => cat.id === produto.categoria);
      produto.cat = categoria ? categoria.nome : 'Categoria não encontrada';
    });

    // Carrega variações e anexa aos produtos
    await this.variacaoService.carregarVariacoes();
    const variacoes = await firstValueFrom(this.variacaoService.variacoes$);
    data.forEach((produto: Produto) => {
      produto.variacoes = variacoes.filter((v) => v.idProd == produto.id);
    });

    this.produtosSubject.next(data as Produto[]);
  }

  async inserir(produto: Produto) {
    produto.idUser = this.loginService.getUserLogado();
    if (!this.validarCampos(produto)) return false;

    const { data, error } = await supabase
      .from('produtos')
      .insert([
        {
          nome: produto.nome,
          valor: produto.valor,
          categoria: produto.categoria,
          idUser: produto.idUser,
          qtd_gancho: produto.qtd_gancho,
        },
      ])
      .select();

    if (error) {
      this.alertaService.erro('Erro ao inserir produto', error.message);
      return false;
    }

    const idNovoProduto = data[0].id;

    // Salva variações sequencialmente
    let tudoCerto = true;
    if (produto.variacoes?.length > 0) {
      for (const variacao of produto.variacoes) {
        variacao.idProd = idNovoProduto;
        variacao.idUser = produto.idUser;
        tudoCerto = (await this.variacaoService.inserir(variacao)) && tudoCerto;
      }
    }

    await this.carregarProdutos();
    if (!tudoCerto) {
      this.alertaService.erro('Atenção', 'O produto foi criado, mas alguma opção não foi gravada. Abra o produto e confira.');
    }
    return true;
  }

  getProdutosSnapshot(): Produto[] {
    return this.produtosSubject.getValue();
  }

  async editar(id: number, produto: Produto) {
    const userId = this.loginService.getUserLogado();

    // 1. Atualiza dados do produto (apenas colunas da tabela)
    const { error } = await supabase
      .from('produtos')
      .update({
        nome: produto.nome,
        valor: produto.valor,
        categoria: produto.categoria,
        qtd_gancho: produto.qtd_gancho,
      })
      .eq('id', id)
      .eq('idUser', userId);

    if (error) {
      this.alertaService.erro('Erro ao editar produto', error.message);
      return false;
    }

    // 2. Sincronização de Variações: Detectar deletadas
    const { data: doBanco, error: erroVar } = await supabase
      .from('variacoes')
      .select('id')
      .eq('idProd', id)
      .eq('idUser', userId);

    if (erroVar) {
      this.alertaService.erro('Erro ao salvar opções', erroVar.message);
      await this.carregarProdutos();
      return false;
    }
    let tudoCerto = true;

    const idsNoBanco = doBanco?.map((v) => v.id) || [];
    const idsNaTela =
      produto.variacoes?.map((v) => v.id).filter((id) => id != null) || [];

    const idsParaRemover = idsNoBanco.filter((id) => !idsNaTela.includes(id));

    for (const idRemover of idsParaRemover) {
      tudoCerto = (await this.variacaoService.deletar(idRemover)) && tudoCerto;
    }

    // 3. Sincronização de Variações: Inserir novas ou Atualizar existentes
    if (produto.variacoes?.length > 0) {
      for (const v of produto.variacoes) {
        v.idProd = id;
        v.idUser = userId;

        const ok = v.id ? await this.variacaoService.editar(v) : await this.variacaoService.inserir(v);
        tudoCerto = ok && tudoCerto;
      }
    }

    await this.carregarProdutos();
    if (!tudoCerto) {
      this.alertaService.erro('Atenção', 'O produto foi salvo, mas alguma opção não foi gravada. Confira e salve de novo.');
    }
    return tudoCerto;
  }

  async buscarId(id: number): Promise<Produto | null> {
    const userId = this.loginService.getUserLogado();

    const { data, error } = await supabase
      .from('produtos')
      .select('*')
      .eq('id', id)
      .eq('idUser', userId)
      .single();

    if (error) {
      console.error('Erro ao buscar produto por ID:', error.message);
      return null;
    }

    // Se precisar das variações quando buscar direto do banco (F5 na página)
    const { data: variacoes } = await supabase
      .from('variacoes')
      .select('*')
      .eq('idProd', id)
      .eq('idUser', userId);

    if (variacoes) {
      data.variacoes = variacoes;
    } else {
      data.variacoes = [];
    }

    return data as Produto;
  }

  async deletar(id?: number): Promise<boolean> {
    const userId = this.loginService.getUserLogado();
    const { error } = await supabase
      .from('produtos')
      .delete()
      .eq('id', id)
      .eq('idUser', userId);

    if (error) {
      console.error('Erro ao deletar produto:', error.message);
      return false;
    }
    await this.carregarProdutos();
    return true;
  }

  private validarCampos(produto: Produto): boolean {
    if (!produto.nome) {
      this.alertaService.info('Obrigatório', 'Nome do produto é obrigatório');
      return false;
    }
    if (!produto.variacoes?.length && (!produto.valor || produto.valor <= 0)) {
      this.alertaService.info(
        'Obrigatório',
        'Defina um valor ou adicione variações',
      );
      return false;
    }
    return true;
  }
}
