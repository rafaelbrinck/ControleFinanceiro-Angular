-- ============================================================================
-- Dieta · Etapa 14 · Lembretes (notificações push)
-- ----------------------------------------------------------------------------
-- PRÉ-REQUISITO: já ter rodado do 07b ao 13.
-- COMO APLICAR: Supabase > SQL Editor > New query > cole este arquivo inteiro > Run.
-- Pode rodar mais de uma vez sem problema.
--
-- O QUE CRIA
--   dieta_push_inscricoes ... aparelhos que aceitaram receber notificações
--   dieta_lembretes_config .. quais lembretes cada pessoa quer
--   dieta_lembretes_enviados  controle para não repetir o mesmo lembrete no dia
--   dieta_push_registrar() .. o app registra o aparelho do usuário da sessão
--   dieta_lembretes_pendentes()  usada SÓ pela função do servidor (a cada 15 min)
--
-- LEMBRETES (horário de Brasília; só se ainda faltar algo):
--   Água ......... 11h (menos de 25% da meta), 15h (menos de 50%), 19h (menos de 80%)
--   Refeições .... 14h sem almoço registrado, 21h sem jantar registrado
--                  (só para quem registrou alimentação nos últimos 14 dias)
--   Pesagem ...... segunda às 8h30, se não houve pesagem nos últimos 6 dias
--
-- SEGURANÇA
--   - Cada pessoa só vê e apaga os próprios aparelhos e preferências.
--   - O controle de envios e a função de pendentes não são acessíveis pelo app;
--     só a função do servidor (chave de serviço, que fica no Supabase) os usa.
-- ============================================================================

begin;

-- ─── 1. Tabelas ────────────────────────────────────────────────────────────
create table if not exists public.dieta_push_inscricoes (
  id          uuid        primary key default gen_random_uuid(),
  id_usuario  text        not null,
  endpoint    text        not null unique check (endpoint like 'https://%'),
  p256dh      text        not null,
  auth        text        not null,
  dispositivo text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists dieta_push_inscricoes_usuario on public.dieta_push_inscricoes (id_usuario);

create table if not exists public.dieta_lembretes_config (
  id_usuario text        primary key,
  agua       boolean     not null default true,
  refeicoes  boolean     not null default true,
  peso       boolean     not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.dieta_lembretes_enviados (
  id_usuario text        not null,
  tipo       text        not null,
  dia        date        not null,
  created_at timestamptz not null default now(),
  primary key (id_usuario, tipo, dia)
);

-- ─── 2. Segurança das tabelas ──────────────────────────────────────────────
alter table public.dieta_push_inscricoes enable row level security;
alter table public.dieta_lembretes_config enable row level security;
alter table public.dieta_lembretes_enviados enable row level security;

do $$
declare p record;
begin
  for p in select tablename, policyname from pg_policies
           where schemaname = 'public'
             and tablename in ('dieta_push_inscricoes', 'dieta_lembretes_config', 'dieta_lembretes_enviados')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end;
$$;

-- Aparelhos: ler e apagar os próprios (registrar é pela função dieta_push_registrar).
create policy dieta_push_select on public.dieta_push_inscricoes
  for select to authenticated using (id_usuario = (select auth.uid())::text);
create policy dieta_push_delete on public.dieta_push_inscricoes
  for delete to authenticated using (id_usuario = (select auth.uid())::text);
revoke all on public.dieta_push_inscricoes from anon;
revoke insert, update on public.dieta_push_inscricoes from authenticated;
grant select, delete on public.dieta_push_inscricoes to authenticated;

-- Preferências de lembretes: só as próprias.
create policy dieta_lembretes_config_select on public.dieta_lembretes_config
  for select to authenticated using (id_usuario = (select auth.uid())::text);
create policy dieta_lembretes_config_insert on public.dieta_lembretes_config
  for insert to authenticated with check (id_usuario = (select auth.uid())::text);
create policy dieta_lembretes_config_update on public.dieta_lembretes_config
  for update to authenticated
  using (id_usuario = (select auth.uid())::text)
  with check (id_usuario = (select auth.uid())::text);
revoke all on public.dieta_lembretes_config from anon;
grant select, insert, update on public.dieta_lembretes_config to authenticated;

-- Envios: nenhum acesso pelo app (RLS ligada e sem regras = bloqueado).
revoke all on public.dieta_lembretes_enviados from anon, authenticated;

-- ─── 3. Registrar este aparelho para o usuário da sessão ───────────────────
-- Se o aparelho estava ligado a outra conta (mesmo navegador), passa para a atual.
create or replace function public.dieta_push_registrar(
  p_endpoint text, p_p256dh text, p_auth text, p_dispositivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_eu text := (select auth.uid())::text;
begin
  if v_eu is null then raise exception 'SEM_SESSAO'; end if;
  if coalesce(p_endpoint, '') not like 'https://%' or length(p_endpoint) > 1000
     or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'INSCRICAO_INVALIDA';
  end if;

  insert into public.dieta_push_inscricoes (id_usuario, endpoint, p256dh, auth, dispositivo)
  values (v_eu, p_endpoint, p_p256dh, p_auth, left(p_dispositivo, 120))
  on conflict (endpoint) do update
    set id_usuario = excluded.id_usuario, p256dh = excluded.p256dh, auth = excluded.auth,
        dispositivo = excluded.dispositivo, updated_at = now();

  insert into public.dieta_lembretes_config (id_usuario) values (v_eu) on conflict do nothing;
end;
$$;

-- ─── 4. Lembretes a enviar agora (uso exclusivo do servidor) ──────────────
-- Cada lembrete vale numa janela de 2 h a partir do horário; é "reservado" na
-- tabela de envios, então nunca sai duas vezes no mesmo dia.
create or replace function public.dieta_lembretes_pendentes()
returns table (id_usuario text, tipo text, titulo text, corpo text, url text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tz   constant text := 'America/Sao_Paulo';
  v_local timestamp := now() at time zone v_tz;
  v_hoje date := v_local::date;
  v_min  int := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;
  v_seg  boolean := extract(isodow from v_local) = 1;
begin
  delete from public.dieta_lembretes_enviados e where e.dia < v_hoje - 30;

  return query
  with usuarios as (
    select distinct i.id_usuario as uid from public.dieta_push_inscricoes i
  ),
  cfg as (
    select u.uid,
           coalesce(c.agua, true) as agua,
           coalesce(c.refeicoes, true) as refeicoes,
           coalesce(c.peso, true) as peso,
           coalesce((select p.meta_agua_ml from public.dieta_perfil p
                     where p.id_usuario = u.uid order by p.created_at limit 1), 2000) as meta_agua,
           (select coalesce(sum(a.ml), 0) from public.dieta_agua a
            where a.id_usuario = u.uid and (a.data_registro at time zone v_tz)::date = v_hoje) as agua_hoje
    from usuarios u
    left join public.dieta_lembretes_config c on c.id_usuario = u.uid
  ),
  candidatos as (
    -- Água
    select c.uid, s.tipo,
           'Hora da água 💧'::text as titulo,
           'Faltam ' || (c.meta_agua - c.agua_hoje)::text || ' ml para a meta de hoje. Que tal um copo agora?' as corpo,
           '/dieta'::text as url
    from cfg c
    cross join (values ('agua_11', 660, 0.25), ('agua_15', 900, 0.50), ('agua_19', 1140, 0.80)) as s(tipo, inicio, fracao)
    where c.agua and v_min between s.inicio and s.inicio + 120
      and c.agua_hoje < c.meta_agua * s.fracao

    union all
    -- Refeições (só para quem usa o registro de alimentação)
    select c.uid, s.tipo, s.titulo, s.corpo, '/dieta/alimentacao'
    from cfg c
    cross join (values
      ('almoco', 840, 'Já almoçou? 🍽️', 'Registre seu almoço para manter a sequência.'),
      ('jantar', 1260, 'E o jantar? 🌙', 'Registre o jantar e feche o dia dentro da meta.')
    ) as s(tipo, inicio, titulo, corpo)
    where c.refeicoes and v_min between s.inicio and s.inicio + 120
      and exists (select 1 from public.dieta_alimentos a
                  where a.id_usuario = c.uid and a.data_registro >= now() - interval '14 days')
      and not exists (select 1 from public.dieta_alimentos a
                      where a.id_usuario = c.uid and a.tipo_refeicao = s.tipo
                        and (a.data_registro at time zone v_tz)::date = v_hoje)

    union all
    -- Pesagem semanal
    select c.uid, 'peso', 'Bom dia! ⚖️', 'Que tal se pesar hoje? Uma pesagem por semana já mostra sua evolução.', '/dieta/peso'
    from cfg c
    where c.peso and v_seg and v_min between 510 and 630
      and not exists (select 1 from public."Peso" p
                      where p.id_usuario = c.uid
                        and coalesce(p.data_registro, p.created_at) >= now() - interval '6 days')
  ),
  reservados as (
    insert into public.dieta_lembretes_enviados as e (id_usuario, tipo, dia)
    select k.uid, k.tipo, v_hoje from candidatos k
    on conflict do nothing
    returning e.id_usuario, e.tipo
  )
  select k.uid, k.tipo, k.titulo, k.corpo, k.url
  from candidatos k
  join reservados r on r.id_usuario = k.uid and r.tipo = k.tipo;
end;
$$;

-- ─── 5. Permissões das funções ─────────────────────────────────────────────
revoke all on function public.dieta_push_registrar(text, text, text, text) from public, anon;
grant execute on function public.dieta_push_registrar(text, text, text, text) to authenticated;
revoke all on function public.dieta_lembretes_pendentes() from public, anon, authenticated;
grant execute on function public.dieta_lembretes_pendentes() to service_role;

commit;

-- ─── 6. Conferência ────────────────────────────────────────────────────────
-- Deve listar as 3 tabelas novas com "rls ligada" e as 2 funções.
select 'tabela: ' || c.relname as item, case when c.relrowsecurity then 'rls ligada' else 'RLS DESLIGADA' end as valor
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('dieta_push_inscricoes', 'dieta_lembretes_config', 'dieta_lembretes_enviados')
union all
select 'função: ' || routine_name::text, 'ok'
from information_schema.routines
where routine_schema = 'public' and routine_name in ('dieta_push_registrar', 'dieta_lembretes_pendentes')
order by 1;
