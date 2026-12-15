// Gera as chaves dos lembretes (notificações push) e o SQL do agendamento.
// Uso (na pasta do projeto):  node scripts/gerar-chaves-push.mjs
//
// Nada é salvo em arquivo: copie o que aparecer na tela para o Supabase.
// A CHAVE PRIVADA e o SEGREDO são confidenciais: não envie para ninguém
// e não salve no projeto.
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pub = publicKey.export({ format: 'jwk' });
const priv = privateKey.export({ format: 'jwk' });

const chavePublica = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(pub.x, 'base64url'),
  Buffer.from(pub.y, 'base64url'),
]).toString('base64url');
const chavePrivada = priv.d;
const segredo = randomBytes(24).toString('base64url');

let urlSupabase = 'https://SEU-PROJETO.supabase.co';
try {
  const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
  const m = /^NG_APP_SUPABASE_URL\s*=\s*["']?([^"'\r\n]+)/m.exec(env);
  if (m) urlSupabase = m[1].trim().replace(/\/+$/, '');
} catch {
  // sem .env: o endereço fica como exemplo para trocar
}

const linha = '─'.repeat(70);
console.log(`
${linha}
1) SEGREDOS — Supabase > Edge Functions > Secrets > "Add new secret"
   (crie um por um: nome à esquerda, valor à direita)
${linha}
VAPID_PUBLIC_KEY   ${chavePublica}
VAPID_PRIVATE_KEY  ${chavePrivada}
VAPID_SUBJECT      mailto:SEU-EMAIL-AQUI
LEMBRETE_SEGREDO   ${segredo}

${linha}
2) AGENDAMENTO — Supabase > SQL Editor > New query > cole tudo abaixo > Run
${linha}
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'dieta-lembretes';

select cron.schedule(
  'dieta-lembretes',
  '*/15 * * * *',
  $cron$
  select net.http_post(
    url := '${urlSupabase}/functions/v1/dieta-lembretes',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-lembrete-segredo', '${segredo}'),
    body := '{}'::jsonb,
    timeout_milliseconds := 15000
  );
  $cron$
);
${linha}
`);
