import { ErrorHandler, Injectable } from '@angular/core';
import { registrarErro } from './registro-erros';

/**
 * Pega os erros que ninguém tratou (falha de código, promessa rejeitada)
 * e guarda no log de erros, além de mostrar no console como o Angular já faz.
 */
@Injectable()
export class ErroGlobalHandler extends ErrorHandler {
  override handleError(erro: unknown): void {
    // Angular às vezes embrulha o erro original em `rejection` (promessas).
    const original = (erro as { rejection?: unknown } | null)?.rejection ?? erro;
    try {
      registrarErro('app', 'Erro inesperado', original);
    } catch {
      super.handleError(erro);
    }
  }
}
