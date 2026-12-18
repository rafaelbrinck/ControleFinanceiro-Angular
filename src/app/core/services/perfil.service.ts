import { Injectable, inject } from '@angular/core';
import { LoginService } from '@app/core/auth/services/login.service';
import { supabase } from '@app/core/data/supabase/supabase.client';
import { registrarErro } from '@app/core/logs/registro-erros';
import { limparNome, tamanhoReduzido, urlComVersao } from '@app/features/perfil/utils/perfil-utils';

const BUCKET = 'foto-usuario';

/**
 * Dados pessoais do usuário logado (tabela `usuarios`, só a própria linha).
 * O id vem da sessão (LoginService), nunca de um campo da tela.
 * Todos os métodos devolvem true/URL em sucesso e false/null em erro
 * (o erro vai para o log); quem chama mostra a mensagem.
 */
@Injectable({ providedIn: 'root' })
export class PerfilService {
  private readonly loginService = inject(LoginService);

  async salvarNome(nome: string): Promise<boolean> {
    const userId = this.loginService.getUserLogado();
    if (!userId) return false;
    const { error } = await supabase.from('usuarios').update({ nome: limparNome(nome) }).eq('id', userId);
    if (error) {
      registrarErro('perfil', 'Erro ao salvar nome', error);
      return false;
    }
    await this.loginService.recarregarUsuario();
    return true;
  }

  /** Reduz a foto (512 px, JPEG) e salva. Devolve a URL nova ou null. */
  async salvarFoto(arquivo: File): Promise<string | null> {
    const imagem = await this.reduzir(arquivo, 512, 'image/jpeg');
    return imagem ? this.enviar(imagem, 'jpg', 'logo', 'foto') : null;
  }

  async removerFoto(): Promise<boolean> {
    return this.limparCampo('logo', 'foto');
  }

  /** Salva o QR Code do Pix (até 800 px, PNG para não borrar). */
  async salvarQrPix(arquivo: File): Promise<string | null> {
    const imagem = await this.reduzir(arquivo, 800, 'image/png');
    return imagem ? this.enviar(imagem, 'png', 'qrcode_pix', 'qr-pix') : null;
  }

  async removerQrPix(): Promise<boolean> {
    return this.limparCampo('qrcode_pix', 'QR do Pix');
  }

  /** Data de criação da conta (da sessão atual; sem chamada extra). */
  async contaCriadaEm(): Promise<string | null> {
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.created_at ?? null;
  }

  private async enviar(
    imagem: Blob,
    extensao: string,
    campo: 'logo' | 'qrcode_pix',
    nomeArquivo: 'foto' | 'qr-pix',
  ): Promise<string | null> {
    const userId = this.loginService.getUserLogado();
    if (!userId) return null;

    // Mesma pasta da foto que já existia (avatars/<id>...).
    const caminho = nomeArquivo === 'foto' ? `avatars/${userId}.${extensao}` : `avatars/${userId}-pix.${extensao}`;
    const { error: erroUpload } = await supabase.storage
      .from(BUCKET)
      .upload(caminho, imagem, { upsert: true, contentType: imagem.type, cacheControl: '3600' });
    if (erroUpload) {
      registrarErro('perfil', `Erro ao enviar ${nomeArquivo}`, erroUpload);
      return null;
    }

    const url = urlComVersao(supabase.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl);
    const { error } = await supabase.from('usuarios').update({ [campo]: url }).eq('id', userId);
    if (error) {
      registrarErro('perfil', `Erro ao gravar ${nomeArquivo} no cadastro`, error);
      return null;
    }
    await this.loginService.recarregarUsuario();
    return url;
  }

  private async limparCampo(campo: 'logo' | 'qrcode_pix', nome: string): Promise<boolean> {
    const userId = this.loginService.getUserLogado();
    if (!userId) return false;
    const { error } = await supabase.from('usuarios').update({ [campo]: null }).eq('id', userId);
    if (error) {
      registrarErro('perfil', `Erro ao remover ${nome}`, error);
      return false;
    }
    await this.loginService.recarregarUsuario();
    return true;
  }

  /** Redesenha a imagem menor. Null se o navegador não conseguir abrir a imagem. */
  private async reduzir(arquivo: File, maximo: number, tipo: 'image/jpeg' | 'image/png'): Promise<Blob | null> {
    try {
      const bitmap = await createImageBitmap(arquivo);
      const { largura, altura } = tamanhoReduzido(bitmap.width, bitmap.height, maximo);
      const canvas = document.createElement('canvas');
      canvas.width = largura;
      canvas.height = altura;
      const ctx = canvas.getContext('2d');
      if (!ctx) return arquivo;
      if (tipo === 'image/jpeg') {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, largura, altura);
      }
      ctx.drawImage(bitmap, 0, 0, largura, altura);
      bitmap.close();
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, tipo, 0.86));
      return blob ?? arquivo;
    } catch (e) {
      // Formato que o navegador não abre (ex.: HEIC em alguns celulares).
      registrarErro('perfil', 'Não foi possível abrir a imagem', e);
      return null;
    }
  }
}
