import { supabase } from '@app/core/data/supabase/supabase.client';
import {
  ArmazenamentoLog,
  ContextoErro,
  RegistradorErros,
  RegistroErro,
  ResultadoEnvio,
  ehErroPermanente,
} from './log-erros';

/**
 * Envia para a tabela app_logs_erro (database/logs/01-criar-log-erros.sql).
 * Só envia com sessão ativa; o user_id é preenchido pelo banco (auth.uid()).
 */
async function enviarParaSupabase(registros: RegistroErro[]): Promise<ResultadoEnvio> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return { ok: false, permanente: false };

  const { error } = await supabase.from('app_logs_erro').insert(registros);
  if (!error) return { ok: true };
  // console.warn de propósito: não pode voltar para o registrador (evita laço).
  console.warn('Não foi possível guardar o log de erro:', error.message);
  return { ok: false, permanente: ehErroPermanente(error) };
}

function armazenamentoLocal(): ArmazenamentoLog | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function contextoAtual(): ContextoErro {
  if (typeof window === 'undefined') return { tela: null, aparelho: null };
  return {
    tela: window.location?.pathname ?? null,
    aparelho: typeof navigator !== 'undefined' ? navigator.userAgent : null,
  };
}

const registrador = new RegistradorErros(enviarParaSupabase, armazenamentoLocal(), contextoAtual);

/**
 * Mostra o erro no console (como antes) e guarda no log de erros.
 *
 * @param modulo  área do app: 'dieta', 'casa', 'app'…
 * @param acao    o que a pessoa estava fazendo (ex.: 'Erro ao registrar alimento')
 * @param detalhe o erro em si (texto, Error ou erro do Supabase)
 */
export function registrarErro(modulo: string, acao: string, detalhe?: unknown): void {
  console.error(`${acao.replace(/:$/, '')}:`, detalhe);
  registrador.registrar(modulo, acao, detalhe);
}

let iniciado = false;

/** Tenta enviar o que ficou guardado: ao abrir o app, ao voltar a internet e ao entrar. */
export function iniciarRegistroErros(): void {
  if (iniciado || typeof window === 'undefined') return;
  iniciado = true;
  const tentar = () => void registrador.descarregar();
  window.addEventListener('online', tentar);
  supabase.auth.onAuthStateChange((evento) => {
    if (evento === 'SIGNED_IN') setTimeout(tentar, 2000);
  });
  setTimeout(tentar, 5000);
}
