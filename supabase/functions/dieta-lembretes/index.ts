// Supabase Edge Function: dieta-lembretes
// ---------------------------------------------------------------------------
// Envia as notificações push dos lembretes da Dieta.
//   • Agendamento (a cada 15 min, pelo pg_cron): header x-lembrete-segredo
//     → busca dieta_lembretes_pendentes() e envia para os aparelhos de cada pessoa.
//   • { acao: 'chave' }  → devolve a chave PÚBLICA (o app precisa dela para se inscrever).
//   • { acao: 'teste' }  → envia uma notificação de teste para o usuário LOGADO
//     (identificado pelo token da sessão, nunca por id enviado pelo app).
//
// Segredos necessários (Supabase > Edge Functions > Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, LEMBRETE_SEGREDO
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem automaticamente.
// A chave de serviço fica só aqui no servidor; nunca vai para o app.
// ---------------------------------------------------------------------------
import webpush from 'npm:web-push@3.6.7';
import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

interface Mensagem {
  tipo: string;
  titulo: string;
  corpo: string;
  url: string;
}

/** Formato que o service worker do Angular (ngsw) entende e exibe sozinho. */
function payload(m: Mensagem): string {
  return JSON.stringify({
    notification: {
      title: m.titulo,
      body: m.corpo,
      icon: '/icons/icon-192x192.png',
      badge: '/icons/icon-72x72.png',
      tag: `dieta-${m.tipo}`,
      lang: 'pt-BR',
      data: { onActionClick: { default: { operation: 'navigateLastFocusedOrOpen', url: m.url } } },
    },
  });
}

async function enviarPara(admin: SupabaseClient, idUsuario: string, m: Mensagem): Promise<{ enviados: number; falhas: number }> {
  const { data, error } = await admin
    .from('dieta_push_inscricoes')
    .select('id, endpoint, p256dh, auth')
    .eq('id_usuario', idUsuario);
  if (error) throw new Error(error.message);

  let enviados = 0;
  let falhas = 0;
  for (const s of data ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload(m),
        { TTL: 60 * 60, urgency: 'normal' },
      );
      enviados++;
    } catch (e) {
      falhas++;
      const status = (e as { statusCode?: number }).statusCode;
      // Aparelho desinstalou o app ou revogou a permissão: remove a inscrição.
      if (status === 404 || status === 410) {
        await admin.from('dieta_push_inscricoes').delete().eq('id', s.id);
      } else {
        console.error('Falha ao enviar push:', status, (e as Error).message);
      }
    }
  }
  return { enviados, falhas };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'Método não permitido' }, 405);

  const publica = Deno.env.get('VAPID_PUBLIC_KEY');
  const privada = Deno.env.get('VAPID_PRIVATE_KEY');
  const assunto = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:lembretes@example.com';
  if (!publica || !privada) return json({ erro: 'Chaves de notificação não configuradas no Supabase.' }, 500);
  webpush.setVapidDetails(assunto, publica, privada);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let corpo: { acao?: string } = {};
  try {
    corpo = await req.json();
  } catch {
    // corpo vazio
  }

  if (corpo.acao === 'chave') return json({ chave: publica });

  if (corpo.acao === 'teste') {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return json({ erro: 'Sessão inválida. Entre novamente.' }, 401);
    const r = await enviarPara(admin, data.user.id, {
      tipo: 'teste',
      titulo: 'Lembretes ativados ✅',
      corpo: 'É assim que seus lembretes da Dieta vão aparecer.',
      url: '/dieta',
    });
    return json(r);
  }

  // Agendamento
  const segredo = Deno.env.get('LEMBRETE_SEGREDO');
  if (!segredo || req.headers.get('x-lembrete-segredo') !== segredo) return json({ erro: 'Não autorizado' }, 401);

  const { data, error } = await admin.rpc('dieta_lembretes_pendentes');
  if (error) {
    console.error('Erro ao buscar lembretes:', error.message);
    return json({ erro: error.message }, 500);
  }
  let enviados = 0;
  let falhas = 0;
  for (const l of (data ?? []) as { id_usuario: string; tipo: string; titulo: string; corpo: string; url: string }[]) {
    const r = await enviarPara(admin, l.id_usuario, { tipo: l.tipo, titulo: l.titulo, corpo: l.corpo, url: l.url });
    enviados += r.enviados;
    falhas += r.falhas;
  }
  return json({ lembretes: data?.length ?? 0, enviados, falhas });
});
