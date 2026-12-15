/** Lembretes (push): regras puras, exportadas para testes. */

export interface ConfigLembretes {
  agua: boolean;
  refeicoes: boolean;
  peso: boolean;
}

export const CONFIG_LEMBRETES_PADRAO: ConfigLembretes = { agua: true, refeicoes: true, peso: true };

export const TIPOS_LEMBRETE: readonly { campo: keyof ConfigLembretes; rotulo: string; descricao: string; icone: string }[] = [
  { campo: 'agua', rotulo: 'Água', descricao: '11h, 15h e 19h, só se estiver abaixo da meta', icone: 'bi-droplet-fill' },
  { campo: 'refeicoes', rotulo: 'Refeições', descricao: '14h sem almoço e 21h sem jantar registrados', icone: 'bi-egg-fried' },
  { campo: 'peso', rotulo: 'Pesagem', descricao: 'Segunda às 8h30, se não se pesou na semana', icone: 'bi-speedometer' },
];

export type SituacaoPush =
  | 'indisponivel_dev' // service worker desligado (ambiente de desenvolvimento)
  | 'sem_suporte' // navegador não suporta push
  | 'ios_instalar' // iPhone/iPad fora do app instalado
  | 'bloqueado' // permissão negada pelo usuário
  | 'disponivel';

export interface AmbientePush {
  swAtivo: boolean;
  temNotification: boolean;
  temPushManager: boolean;
  ios: boolean;
  instalado: boolean;
  permissao: 'default' | 'granted' | 'denied' | null;
}

export function situacaoPush(a: AmbientePush): SituacaoPush {
  if (a.ios && !a.instalado) return 'ios_instalar';
  if (!a.temNotification || !a.temPushManager) return a.ios ? 'ios_instalar' : 'sem_suporte';
  if (!a.swAtivo) return 'indisponivel_dev';
  if (a.permissao === 'denied') return 'bloqueado';
  return 'disponivel';
}

export function detectarIos(userAgent: string, plataforma: string, toques: number): boolean {
  // iPadOS se apresenta como Mac, mas tem tela de toque.
  return /iphone|ipad|ipod/i.test(userAgent) || (plataforma === 'MacIntel' && toques > 1);
}

/** Nome curto do aparelho para a lista de inscrições (ex.: "iPhone", "Android", "Windows"). */
export function nomeDispositivo(userAgent: string): string {
  if (/iphone/i.test(userAgent)) return 'iPhone';
  if (/ipad/i.test(userAgent)) return 'iPad';
  if (/android/i.test(userAgent)) return 'Android';
  if (/windows/i.test(userAgent)) return 'Windows';
  if (/mac os/i.test(userAgent)) return 'Mac';
  return 'Navegador';
}

export function mensagemErroLembretes(mensagem: string | null | undefined): string {
  const m = mensagem ?? '';
  if (/dieta_push|dieta_lembretes|does not exist|schema cache|42883|42P01/i.test(m)) {
    return 'Os lembretes ainda não foram ativados no banco. Rode o arquivo database/dieta/14-lembretes.sql no Supabase.';
  }
  if (/Failed to send a request|FunctionsFetchError|404|not found/i.test(m)) {
    return 'A função "dieta-lembretes" ainda não foi criada no Supabase. Siga o passo a passo dos lembretes.';
  }
  if (/chaves de notificação/i.test(m)) return 'Faltam as chaves de notificação nos segredos do Supabase.';
  if (/permission|denied|NotAllowedError/i.test(m)) return 'Permissão de notificação negada neste aparelho.';
  return 'Não foi possível concluir. Tente novamente.';
}
