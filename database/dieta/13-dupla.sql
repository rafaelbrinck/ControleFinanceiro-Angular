-- ============================================================================
-- Dieta · Etapa 13 · Modo casal ("Em dupla")
-- ----------------------------------------------------------------------------
-- PRÉ-REQUISITO: já ter rodado do 07b ao 12.
-- COMO APLICAR: Supabase > SQL Editor > New query > cole este arquivo inteiro > Run.
-- Pode rodar mais de uma vez sem problema.
--
-- COMO FUNCIONA
--   - Uma pessoa gera um código de convite (vale 24 h); a outra digita o código.
--   - Cada pessoa só pode estar em uma dupla. Qualquer uma pode encerrar quando quiser.
--   - Cada pessoa escolhe o que compartilha:
--       progresso (nível, XP, conquistas, treinos, água) ... ligado por padrão
--       peso (só a VARIAÇÃO da média semanal, nunca o peso) .. desligado por padrão
--       alimentação (dias registrados / dentro da meta) ..... desligado por padrão
--
-- SEGURANÇA
--   - NENHUMA regra de acesso das tabelas de peso, treino, alimentação etc. muda:
--     ninguém lê os registros do outro.
--   - O par vê apenas um RESUMO calculado pela função dieta_dupla_painel(), que
--     respeita as escolhas de compartilhamento de cada um.
--   - Todas as funções usam o usuário da sessão (auth.uid()); nenhuma aceita id de
--     usuário vindo do app.
-- ============================================================================

begin;

-- ─── 1. Tabelas ────────────────────────────────────────────────────────────
create table if not exists public.dieta_duplas (
  id            uuid        primary key default gen_random_uuid(),
  usuario_a     text        not null,
  usuario_b     text,
  codigo        text,
  codigo_expira timestamptz,
  status        text        not null default 'pendente' check (status in ('pendente', 'ativa', 'encerrada')),
  created_at    timestamptz not null default now(),
  ativada_em    timestamptz,
  encerrada_em  timestamptz,
  check (usuario_b is null or usuario_b <> usuario_a)
);

create unique index if not exists dieta_duplas_codigo_unico
  on public.dieta_duplas (codigo) where status = 'pendente';
create index if not exists dieta_duplas_a on public.dieta_duplas (usuario_a) where status <> 'encerrada';
create index if not exists dieta_duplas_b on public.dieta_duplas (usuario_b) where status <> 'encerrada';

create table if not exists public.dieta_dupla_preferencias (
  id_usuario               text        primary key,
  apelido                  text        check (apelido is null or char_length(btrim(apelido)) between 1 and 30),
  compartilhar_progresso   boolean     not null default true,
  compartilhar_peso        boolean     not null default false,
  compartilhar_alimentacao boolean     not null default false,
  updated_at               timestamptz not null default now()
);

-- ─── 2. Segurança das tabelas ──────────────────────────────────────────────
alter table public.dieta_duplas enable row level security;
alter table public.dieta_dupla_preferencias enable row level security;

do $$
declare p record;
begin
  for p in select tablename, policyname from pg_policies
           where schemaname = 'public' and tablename in ('dieta_duplas', 'dieta_dupla_preferencias')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end;
$$;

-- Duplas: cada um vê só as suas; criar/entrar/encerrar só pelas funções abaixo.
create policy dieta_duplas_leitura on public.dieta_duplas
  for select to authenticated
  using ((select auth.uid())::text in (usuario_a, usuario_b));
revoke all on public.dieta_duplas from anon;
revoke insert, update, delete on public.dieta_duplas from authenticated;
grant select on public.dieta_duplas to authenticated;

-- Preferências: cada um lê e grava só as suas.
create policy dieta_dupla_pref_select on public.dieta_dupla_preferencias
  for select to authenticated using (id_usuario = (select auth.uid())::text);
create policy dieta_dupla_pref_insert on public.dieta_dupla_preferencias
  for insert to authenticated with check (id_usuario = (select auth.uid())::text);
create policy dieta_dupla_pref_update on public.dieta_dupla_preferencias
  for update to authenticated
  using (id_usuario = (select auth.uid())::text)
  with check (id_usuario = (select auth.uid())::text);
revoke all on public.dieta_dupla_preferencias from anon;
grant select, insert, update on public.dieta_dupla_preferencias to authenticated;

-- ─── 3. Gerar convite ──────────────────────────────────────────────────────
create or replace function public.dieta_dupla_criar_convite()
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu     text := (select auth.uid())::text;
  v_codigo text;
  v_expira timestamptz := now() + interval '24 hours';
begin
  if v_eu is null then raise exception 'SEM_SESSAO'; end if;
  perform pg_advisory_xact_lock(hashtext('dieta_dupla:' || v_eu));

  if exists (select 1 from public.dieta_duplas d
             where d.status = 'ativa' and v_eu in (d.usuario_a, d.usuario_b)) then
    raise exception 'JA_EM_DUPLA';
  end if;

  -- Convite anterior ainda pendente é substituído.
  update public.dieta_duplas set status = 'encerrada', encerrada_em = now(), codigo = null
  where usuario_a = v_eu and status = 'pendente';

  loop
    v_codigo := upper(substr(md5(gen_random_uuid()::text), 1, 8));
    exit when not exists (select 1 from public.dieta_duplas d where d.codigo = v_codigo and d.status = 'pendente');
  end loop;

  insert into public.dieta_duplas (usuario_a, codigo, codigo_expira, status)
  values (v_eu, v_codigo, v_expira, 'pendente');

  return json_build_object('codigo', v_codigo, 'expira', v_expira);
end;
$$;

-- ─── 4. Entrar com um código ───────────────────────────────────────────────
create or replace function public.dieta_dupla_entrar(p_codigo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu     text := (select auth.uid())::text;
  v_codigo text := upper(regexp_replace(coalesce(p_codigo, ''), '[^0-9A-Za-z]', '', 'g'));
  v_dupla  public.dieta_duplas%rowtype;
begin
  if v_eu is null then raise exception 'SEM_SESSAO'; end if;
  perform pg_advisory_xact_lock(hashtext('dieta_dupla:' || v_eu));

  if exists (select 1 from public.dieta_duplas d
             where d.status = 'ativa' and v_eu in (d.usuario_a, d.usuario_b)) then
    raise exception 'JA_EM_DUPLA';
  end if;

  select * into v_dupla from public.dieta_duplas d
  where d.codigo = v_codigo and d.status = 'pendente'
  for update;

  if not found or v_dupla.codigo_expira < now() then raise exception 'CODIGO_INVALIDO'; end if;
  if v_dupla.usuario_a = v_eu then raise exception 'CODIGO_PROPRIO'; end if;
  if exists (select 1 from public.dieta_duplas d
             where d.status = 'ativa' and v_dupla.usuario_a in (d.usuario_a, d.usuario_b)) then
    raise exception 'CODIGO_INVALIDO';
  end if;

  -- Convite que eu tinha gerado deixa de valer.
  update public.dieta_duplas set status = 'encerrada', encerrada_em = now(), codigo = null
  where usuario_a = v_eu and status = 'pendente';

  update public.dieta_duplas
  set usuario_b = v_eu, status = 'ativa', ativada_em = now(), codigo = null, codigo_expira = null
  where id = v_dupla.id;
end;
$$;

-- ─── 5. Encerrar (dupla ativa ou convite pendente) ─────────────────────────
create or replace function public.dieta_dupla_encerrar()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_eu text := (select auth.uid())::text;
begin
  if v_eu is null then raise exception 'SEM_SESSAO'; end if;
  update public.dieta_duplas
  set status = 'encerrada', encerrada_em = now(), codigo = null
  where status in ('pendente', 'ativa') and v_eu in (usuario_a, usuario_b);
end;
$$;

-- ─── 6. Resumo de uma pessoa (uso interno do painel) ───────────────────────
create or replace function public.dieta_dupla_resumo(p_usuario text, p_peso boolean, p_alimentacao boolean)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz        constant text := 'America/Sao_Paulo';
  v_semana    date := date_trunc('week', now() at time zone v_tz)::date;
  v_ini       timestamptz := v_semana::timestamp at time zone v_tz;
  v_ini_ant   timestamptz := (v_semana - 7)::timestamp at time zone v_tz;
  v_xp        bigint;
  v_xp_semana bigint;
  v_nivel     int;
  v_nivel_nm  text;
  v_nivel_ic  text;
  v_res       jsonb;
  v_peso_at   numeric;
  v_peso_ant  numeric;
begin
  select coalesce(sum(h.pontos), 0) into v_xp from public.dieta_historico_xp h where h.id_usuario = p_usuario;
  select coalesce(sum(h.pontos), 0) into v_xp_semana
  from public.dieta_historico_xp h where h.id_usuario = p_usuario and h.created_at >= v_ini;

  select n.nivel, n.nome, n.icone into v_nivel, v_nivel_nm, v_nivel_ic
  from public.dieta_niveis n where n.xp_minimo <= v_xp order by n.xp_minimo desc limit 1;

  v_res := jsonb_build_object(
    'xp_total', v_xp,
    'xp_semana', v_xp_semana,
    'nivel', v_nivel,
    'nivel_nome', v_nivel_nm,
    'nivel_icone', v_nivel_ic,
    'conquistas', (select count(*) from public.dieta_usuario_conquistas u where u.id_usuario = p_usuario),
    'treinos_semana', (select count(*) from public."Exercicio" e
                       where e.id_usuario = p_usuario and coalesce(e.tempo, 0) > 0
                         and coalesce(e.data_registro, e.created_at) >= v_ini
                         and coalesce(e.data_registro, e.created_at) <= now()),
    'minutos_semana', (select coalesce(sum(greatest(e.tempo, 0)), 0) / 60 from public."Exercicio" e
                       where e.id_usuario = p_usuario
                         and coalesce(e.data_registro, e.created_at) >= v_ini
                         and coalesce(e.data_registro, e.created_at) <= now()),
    'dias_agua_semana', (select count(*) from public.dieta_historico_xp h
                         where h.id_usuario = p_usuario and h.origem = 'agua'
                           and h.referencia_id >= v_semana::text
                           and h.referencia_id <= (v_semana + 6)::text)
  );

  if p_alimentacao then
    v_res := v_res || jsonb_build_object(
      'dias_alimentacao_semana', (select count(distinct (a.data_registro at time zone v_tz)::date)
                                  from public.dieta_alimentos a
                                  where a.id_usuario = p_usuario and a.data_registro >= v_ini and a.data_registro <= now()),
      'dias_meta_calorias_semana', (select count(*) from public.dieta_historico_xp h
                                    where h.id_usuario = p_usuario and h.origem = 'calorias'
                                      and h.referencia_id >= v_semana::text)
    );
  end if;

  if p_peso then
    select avg(p.peso) into v_peso_at from public."Peso" p
    where p.id_usuario = p_usuario
      and coalesce(p.data_registro, p.created_at) >= v_ini and coalesce(p.data_registro, p.created_at) <= now();
    select avg(p.peso) into v_peso_ant from public."Peso" p
    where p.id_usuario = p_usuario
      and coalesce(p.data_registro, p.created_at) >= v_ini_ant and coalesce(p.data_registro, p.created_at) < v_ini;
    v_res := v_res || jsonb_build_object(
      'variacao_peso_semana', case when v_peso_at is null or v_peso_ant is null then null
                                   else round(v_peso_at - v_peso_ant, 1) end
    );
  end if;

  return v_res::json;
end;
$$;

-- ─── 7. Painel: minha dupla, eu e o par (respeitando o que cada um compartilha) ─
create or replace function public.dieta_dupla_painel()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu     text := (select auth.uid())::text;
  v_dupla  public.dieta_duplas%rowtype;
  v_par    text;
  v_pref   public.dieta_dupla_preferencias%rowtype;
  v_minhas public.dieta_dupla_preferencias%rowtype;
begin
  if v_eu is null then raise exception 'SEM_SESSAO'; end if;

  select * into v_minhas from public.dieta_dupla_preferencias where id_usuario = v_eu;

  select * into v_dupla from public.dieta_duplas d
  where d.status in ('ativa', 'pendente') and v_eu in (d.usuario_a, d.usuario_b)
  order by (d.status = 'ativa') desc, d.created_at desc
  limit 1;

  if not found then
    return json_build_object('status', 'sem_dupla', 'eu', json_build_object('apelido', v_minhas.apelido));
  end if;

  if v_dupla.status = 'pendente' then
    if v_dupla.codigo_expira < now() then
      return json_build_object('status', 'sem_dupla', 'eu', json_build_object('apelido', v_minhas.apelido));
    end if;
    return json_build_object('status', 'pendente', 'codigo', v_dupla.codigo, 'expira', v_dupla.codigo_expira,
                             'eu', json_build_object('apelido', v_minhas.apelido));
  end if;

  v_par := case when v_dupla.usuario_a = v_eu then v_dupla.usuario_b else v_dupla.usuario_a end;
  select * into v_pref from public.dieta_dupla_preferencias where id_usuario = v_par;

  return json_build_object(
    'status', 'ativa',
    'desde', v_dupla.ativada_em,
    'eu', (public.dieta_dupla_resumo(v_eu, true, true)::jsonb
           || jsonb_build_object('apelido', v_minhas.apelido))::json,
    'par', case when coalesce(v_pref.compartilhar_progresso, true)
                then (public.dieta_dupla_resumo(v_par, coalesce(v_pref.compartilhar_peso, false),
                                                coalesce(v_pref.compartilhar_alimentacao, false))::jsonb
                      || jsonb_build_object('apelido', v_pref.apelido, 'compartilha_progresso', true))::json
                else json_build_object('apelido', v_pref.apelido, 'compartilha_progresso', false)
           end
  );
end;
$$;

-- ─── 8. Permissões das funções ─────────────────────────────────────────────
revoke all on function public.dieta_dupla_resumo(text, boolean, boolean) from public, anon, authenticated;
revoke all on function public.dieta_dupla_criar_convite() from public, anon;
revoke all on function public.dieta_dupla_entrar(text) from public, anon;
revoke all on function public.dieta_dupla_encerrar() from public, anon;
revoke all on function public.dieta_dupla_painel() from public, anon;
grant execute on function public.dieta_dupla_criar_convite() to authenticated;
grant execute on function public.dieta_dupla_entrar(text) to authenticated;
grant execute on function public.dieta_dupla_encerrar() to authenticated;
grant execute on function public.dieta_dupla_painel() to authenticated;

commit;

-- ─── 9. Conferência ────────────────────────────────────────────────────────
-- Deve listar as 4 funções que o app usa e as regras de acesso das 2 tabelas novas.
select 'função: ' || routine_name::text as item, 'ok' as valor
from information_schema.routines
where routine_schema = 'public'
  and routine_name in ('dieta_dupla_criar_convite', 'dieta_dupla_entrar', 'dieta_dupla_encerrar', 'dieta_dupla_painel')
union all
select 'regra: ' || tablename::text, policyname::text
from pg_policies
where schemaname = 'public' and tablename in ('dieta_duplas', 'dieta_dupla_preferencias')
order by 1, 2;
