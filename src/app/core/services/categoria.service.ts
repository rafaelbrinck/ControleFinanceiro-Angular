import { Injectable } from '@angular/core';
import { Categoria } from '@app/shared/models/categoria';
import { BehaviorSubject, Observable } from 'rxjs';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { LoginService } from '@app/core/auth/services/login.service';

@Injectable({
  providedIn: 'root',
})
export class CategoriaService {
  private categoriaSubject = new BehaviorSubject<Categoria[]>([]);
  public categorias$: Observable<Categoria[]> =
    this.categoriaSubject.asObservable();

  constructor(private loginService: LoginService) {}

  async retornarVenda(): Promise<Categoria | null> {
    const userId = this.loginService.getUserLogado();
    const { data, error } = await supabase
      .from('categoria')
      .select('*')
      .eq('userId', userId)
      .eq('nome', 'Vendas')
      .single();
    if (error) {
      console.error('Erro ao buscar categoria de vendas:', error.message);
      return null;
    }
    return data as Categoria;
  }

  async carregarCategorias() {
    const userId = this.loginService.getUserLogado();
    const { data, error } = await supabase
      .from('categoria')
      .select('*')
      .eq('userId', userId)
      .order('tipo', { ascending: true });

    if (error) {
      console.error('Erro ao carregar categorias:', error.message);
      return;
    }

    if (data) {
      this.categoriaSubject.next(data);
    }
  }

  getCategoriasSnapshot(): Categoria[] {
    return this.categoriaSubject.getValue();
  }

  async inserir(categoria: Categoria): Promise<boolean> {
    categoria.userId = this.loginService.getUserLogado();

    if (!categoria.nome) {
      return false;
    }

    const { error } = await supabase.from('categoria').insert([
      {
        nome: categoria.nome,
        userId: categoria.userId,
        tipo: categoria.tipo,
        categoria_mae: categoria.categoria_mae || null, // <--- Enviando a categoria mãe
      },
    ]);

    if (error) {
      console.error('Erro ao inserir categoria:', error.message);
      return false;
    }
    await this.carregarCategorias();
    return true;
  }

  async listar(tipo: string): Promise<Categoria[]> {
    const userId = this.loginService.getUserLogado();

    const { data, error } = await supabase
      .from('categoria')
      .select('*')
      .eq('userId', userId)
      .eq('tipo', tipo);

    if (error) {
      console.error('Erro ao listar categorias:', error.message);
      return [];
    }

    return data || [];
  }

  async listarTudo(): Promise<Categoria[]> {
    const userId = this.loginService.getUserLogado();

    const { data, error } = await supabase
      .from('categoria')
      .select('*')
      .eq('userId', userId);

    if (error) {
      console.error('Erro ao listar todas as categorias:', error.message);
      return [];
    }

    return data || [];
  }

  async buscarNome(nome: string): Promise<boolean> {
    const userId = this.loginService.getUserLogado();

    const { data, error } = await supabase
      .from('categoria')
      .select('*')
      .eq('userId', userId)
      .eq('nome', nome);

    if (error) {
      console.error('Erro ao buscar nome:', error.message);
      return true; // Retorna true por segurança
    }

    return !data || data.length === 0;
  }

  async buscarId(id: number): Promise<Categoria | null> {
    const userId = this.loginService.getUserLogado();

    const { data, error } = await supabase
      .from('categoria')
      .select('*')
      .eq('id', id)
      .eq('userId', userId)
      .single();

    if (error) {
      console.error('Erro ao buscar categoria por ID:', error.message);
      return null;
    }

    return data || null;
  }

  async deletar(id: number): Promise<boolean> {
    const userId = this.loginService.getUserLogado();
    const { error } = await supabase.from('categoria').delete().eq('id', id).eq('userId', userId);

    if (error) {
      console.error('Erro ao deletar categoria:', error.message);
      return false;
    }
    await this.carregarCategorias();
    return true;
  }
}
