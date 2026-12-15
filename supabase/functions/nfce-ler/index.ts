// Supabase Edge Function: nfce-ler
// ---------------------------------------------------------------------------
// Lê uma NFC-e do RS a partir do QR Code e devolve só mercado, totais e
// produtos. Não grava nada: quem salva é o app, com a sessão do usuário
// (as regras de acesso do banco continuam valendo).
//
//   POST { p: "<chave>|2|1|1|<hash>" }   (o parâmetro "p" do link do QR)
//   → { nota: { chave, mercado, emitidaEm, total, desconto, valorPago, itens[] } }
//   → { erro: "mensagem para a pessoa" }
//
// Segurança:
//   • Só atende quem está logado (token da sessão conferido aqui).
//   • O endereço consultado é montado aqui, só na SEFAZ-RS: o app não escolhe
//     o site (a função não serve para buscar qualquer página).
//   • Dados do consumidor (CPF/nome) da página nunca são lidos nem devolvidos.
//   • Não usa a chave de serviço; nada é salvo nem registrado no log.
//
// Arquivos: index.ts (este) + nfce.ts (regras, com testes em nfce.test.ts).
// ---------------------------------------------------------------------------
import { createClient } from 'npm:@supabase/supabase-js@2';
import { decodificar, lerNota, validarParametro } from './nfce.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const TEMPO_MAX_MS = 15_000;
const TAMANHO_MAX = 3 * 1024 * 1024;

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

async function lerCorpo(resp: Response): Promise<Uint8Array> {
  const leitor = resp.body?.getReader();
  if (!leitor) return new Uint8Array();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.length;
    if (total > TAMANHO_MAX) {
      await leitor.cancel();
      throw new Error('GRANDE_DEMAIS');
    }
    partes.push(value);
  }
  const tudo = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    tudo.set(p, pos);
    pos += p.length;
  }
  return tudo;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'Método não permitido' }, 405);

  // 1. Quem está pedindo (pela sessão, nunca por id enviado pelo app).
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: usuario, error: erroSessao } = await supabase.auth.getUser(token);
  if (!token || erroSessao || !usuario.user) return json({ erro: 'Sessão inválida. Entre novamente.' }, 401);

  // 2. O QR é mesmo de uma NFC-e do RS?
  let corpo: { p?: unknown } = {};
  try {
    corpo = await req.json();
  } catch {
    // corpo vazio
  }
  const v = validarParametro(corpo.p);
  if (!v.ok) return json({ erro: v.erro }, 400);

  // 3. Consulta a página pública da nota na SEFAZ-RS.
  let html: string;
  try {
    const resp = await fetch(v.url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TEMPO_MAX_MS),
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' },
    });
    if (resp.status !== 200) {
      console.error('SEFAZ-RS respondeu', resp.status);
      return json({ erro: 'A SEFAZ-RS não respondeu como esperado. Tente de novo em instantes.' }, 502);
    }
    html = decodificar(await lerCorpo(resp));
  } catch (e) {
    const nome = (e as Error).name;
    console.error('Falha ao consultar SEFAZ-RS:', nome);
    const msg = nome === 'TimeoutError'
      ? 'A SEFAZ-RS demorou demais para responder. Tente de novo em instantes.'
      : 'Não foi possível falar com a SEFAZ-RS agora. Tente de novo em instantes.';
    return json({ erro: msg }, 502);
  }

  // 4. Extrai só o que interessa.
  try {
    return json({ nota: lerNota(html, v.chave) });
  } catch {
    if (/captcha/i.test(html)) {
      console.error('SEFAZ-RS pediu verificação (captcha)');
      return json({ erro: 'A SEFAZ-RS pediu uma verificação extra e não liberou a nota. Tente mais tarde.' }, 502);
    }
    return json({
      erro: 'A nota não foi encontrada na SEFAZ-RS. Se a compra foi agora há pouco, espere alguns minutos e tente de novo.',
    }, 404);
  }
});
