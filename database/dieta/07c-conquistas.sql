-- ============================================================================
-- Dieta · Etapa 07C · Conquistas + XP de metas semanais
-- ----------------------------------------------------------------------------
-- PRÉ-REQUISITO: ter rodado antes o arquivo 07b-xp.sql.
-- COMO APLICAR: Supabase > SQL Editor > New query > cole este arquivo inteiro > Run.
-- Pode rodar mais de uma vez sem problema.
--
-- REGRAS
--   - Conquistas são desbloqueadas pelo banco, uma única vez, e nunca são retiradas.
--   - Cada conquista dá o XP indicado no catálogo (uma vez).
--   - Meta semanal cumprida: +50 XP por meta, uma vez por semana (segunda a domingo).
--     Esse XP é mantido mesmo se depois um registro da semana for excluído.
--   - Contam os mesmos registros que dão XP: lançados até 7 dias depois da
--     atividade e sem data futura. "Dia" = fuso America/Sao_Paulo.
--
-- SEGURANÇA
--   - Catálogo e conquistas do usuário ficam SOMENTE LEITURA para o app.
--   - Funções não podem ser chamadas pelo app; só os gatilhos as executam.
-- ============================================================================

begin;

-- ─── 1. Regra comum: o registro vale para XP/conquistas? ───────────────────
create or replace function public.dieta_registro_valido(p_quando timestamptz, p_criado timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_quando <= p_criado + interval '5 minutes'
     and p_quando >= p_criado - interval '7 days';
$$;

-- ─── 2. Catálogo de conquistas (insere só os códigos que ainda não existem) ─
-- Sua tabela exige criterio_tipo e criterio_valor: são só descritivos (quem decide
-- o desbloqueio é a função abaixo, pelo código da conquista).
insert into public.dieta_conquistas
  (id, codigo, nome, descricao, icone, xp_recompensa, categoria, criterio_tipo, criterio_valor, ativa)
select gen_random_uuid(), v.codigo, v.nome, v.descricao, v.icone, v.xp, v.categoria, v.criterio_tipo, v.criterio_valor, true
from (values
  ('primeira_pesagem',   'Primeiro passo',        'Registre sua primeira pesagem.',                       '⚖️', 20,  'peso', 'pesagens', 1),
  ('pesagens_10',        'De olho na balança',    'Registre seu peso em 10 dias diferentes.',             '📊', 50,  'peso', 'pesagens', 10),
  ('pesagens_30',        'Acompanhamento firme',  'Registre seu peso em 30 dias diferentes.',             '📈', 120, 'peso', 'pesagens', 30),
  ('meta_peso_atingida', 'Meta de peso atingida', 'Chegue ao peso da sua meta (diferença de até 0,1 kg).', '🎯', 200, 'peso', 'meta_peso', 1),
  ('primeiro_treino',    'Primeiro treino',       'Registre seu primeiro exercício.',                     '🏁', 20,  'exercicio', 'treinos', 1),
  ('treinos_10',         'Pegando o ritmo',       'Complete 10 treinos.',                                 '💪', 50,  'exercicio', 'treinos', 10),
  ('treinos_50',         'Treino é rotina',       'Complete 50 treinos.',                                 '🏋️', 150, 'exercicio', 'treinos', 50),
  ('horas_10',           '10 horas de suor',      'Some 10 horas de exercício.',                          '⏱️', 100, 'exercicio', 'horas_exercicio', 10),
  ('horas_50',           '50 horas de suor',      'Some 50 horas de exercício.',                          '🔥', 250, 'exercicio', 'horas_exercicio', 50),
  ('variedade_4',        'Eclético',              'Pratique 4 tipos diferentes de exercício.',            '🎨', 50,  'exercicio', 'tipos_exercicio', 4),
  ('sequencia_3',        'Três seguidos',         'Treine 3 dias seguidos.',                              '✨', 30,  'sequencia', 'sequencia_dias', 3),
  ('sequencia_7',        'Semana completa',       'Treine 7 dias seguidos.',                              '🗓️', 100, 'sequencia', 'sequencia_dias', 7),
  ('sequencia_30',       'Imparável',             'Treine 30 dias seguidos.',                             '👑', 400, 'sequencia', 'sequencia_dias', 30),
  ('primeira_meta',      'Meta cumprida',         'Cumpra uma meta semanal.',                             '🏆', 30,  'metas', 'metas_cumpridas', 1),
  ('metas_10',           'Mestre das metas',      'Cumpra 10 metas semanais.',                            '🥇', 150, 'metas', 'metas_cumpridas', 10)
) as v(codigo, nome, descricao, icone, xp, categoria, criterio_tipo, criterio_valor)
where not exists (select 1 from public.dieta_conquistas c where c.codigo = v.codigo);

-- ─── 3. Avaliação de conquistas e metas de um usuário ──────────────────────
create or replace function public.dieta_avaliar_conquistas(p_usuario text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz           constant text := 'America/Sao_Paulo';
  v_pesagens     int;
  v_dias_pesagem int;
  v_treinos      int;
  v_segundos     bigint;
  v_tipos        int;
  v_melhor_seq   int;
  v_meta_peso    numeric;
  v_peso_atual   numeric;
  v_maior_dist   numeric;
  v_semana       date;
  v_ini          timestamptz;
  v_fim          timestamptz;
  v_valor        numeric;
  v_metas_total  int;
  v_codigos      text[];
  r              record;
begin
  if p_usuario is null then
    return;
  end if;

  perform pg_advisory_xact_lock(hashtext('dieta_conq:' || p_usuario));

  -- Pesagens válidas
  select count(*),
         count(distinct (coalesce(p.data_registro, p.created_at) at time zone v_tz)::date)
    into v_pesagens, v_dias_pesagem
  from public."Peso" p
  where p.id_usuario = p_usuario
    and public.dieta_registro_valido(coalesce(p.data_registro, p.created_at), p.created_at);

  -- Treinos válidos
  select count(*),
         coalesce(sum(greatest(e.tempo, 0)), 0),
         count(distinct lower(btrim(e.tipo_exercicio)))
    into v_treinos, v_segundos, v_tipos
  from public."Exercicio" e
  where e.id_usuario = p_usuario
    and coalesce(e.tempo, 0) > 0
    and public.dieta_registro_valido(coalesce(e.data_registro, e.created_at), e.created_at);

  -- Maior sequência de dias seguidos com treino
  with dias as (
    select distinct (coalesce(e.data_registro, e.created_at) at time zone v_tz)::date as dia
    from public."Exercicio" e
    where e.id_usuario = p_usuario
      and coalesce(e.tempo, 0) > 0
      and public.dieta_registro_valido(coalesce(e.data_registro, e.created_at), e.created_at)
  ),
  grupos as (
    select dia - (row_number() over (order by dia))::int as grupo from dias
  )
  select coalesce(max(qtd), 0) into v_melhor_seq
  from (select count(*) as qtd from grupos group by grupo) s;

  -- Meta de peso: atingida pela pesagem mais recente, depois de já ter estado
  -- a 1 kg ou mais da meta (evita ganhar só por definir a meta igual ao peso atual).
  select pf.peso_meta into v_meta_peso
  from public.dieta_perfil pf
  where pf.id_usuario = p_usuario
  order by pf.created_at
  limit 1;

  if v_meta_peso is not null then
    select p.peso into v_peso_atual
    from public."Peso" p
    where p.id_usuario = p_usuario
      and public.dieta_registro_valido(coalesce(p.data_registro, p.created_at), p.created_at)
    order by coalesce(p.data_registro, p.created_at) desc, p.id desc
    limit 1;

    select max(abs(p.peso - v_meta_peso)) into v_maior_dist
    from public."Peso" p
    where p.id_usuario = p_usuario
      and public.dieta_registro_valido(coalesce(p.data_registro, p.created_at), p.created_at);
  end if;

  -- Metas semanais da semana atual (mesmo cálculo do app)
  v_semana := date_trunc('week', now() at time zone v_tz)::date;
  v_ini := v_semana::timestamp at time zone v_tz;
  v_fim := least((v_semana + 7)::timestamp at time zone v_tz, now());

  for r in
    select m.id, m.tipo, m.titulo, m.valor_alvo
    from public.dieta_metas m
    where m.id_usuario = p_usuario and m.ativa and coalesce(m.valor_alvo, 0) > 0
  loop
    v_valor := case r.tipo
      when 'minutos_semana' then (
        select coalesce(sum(greatest(e.tempo, 0)), 0) / 60
        from public."Exercicio" e
        where e.id_usuario = p_usuario
          and coalesce(e.data_registro, e.created_at) >= v_ini
          and coalesce(e.data_registro, e.created_at) <= v_fim)
      when 'sessoes_semana' then (
        select count(*)
        from public."Exercicio" e
        where e.id_usuario = p_usuario
          and coalesce(e.data_registro, e.created_at) >= v_ini
          and coalesce(e.data_registro, e.created_at) <= v_fim)
      when 'dias_ativos_semana' then (
        select count(distinct (coalesce(e.data_registro, e.created_at) at time zone v_tz)::date)
        from public."Exercicio" e
        where e.id_usuario = p_usuario
          and coalesce(e.data_registro, e.created_at) >= v_ini
          and coalesce(e.data_registro, e.created_at) <= v_fim)
      when 'pesagens_semana' then (
        select count(*)
        from public."Peso" p
        where p.id_usuario = p_usuario
          and coalesce(p.data_registro, p.created_at) >= v_ini
          and coalesce(p.data_registro, p.created_at) <= v_fim)
      else null
    end;

    if v_valor is not null and v_valor >= r.valor_alvo then
      insert into public.dieta_historico_xp (id, id_usuario, pontos, origem, referencia_id, chave_evento, descricao, created_at)
      select gen_random_uuid(), p_usuario, 50, 'meta', r.id::text || ':' || v_semana::text,
             'meta:' || p_usuario || ':' || r.id::text || ':' || v_semana::text,
             left('Meta cumprida: ' || coalesce(r.titulo, 'meta semanal'), 120), now()
      where not exists (
        select 1 from public.dieta_historico_xp h
        where h.id_usuario = p_usuario and h.origem = 'meta'
          and h.referencia_id = r.id::text || ':' || v_semana::text
      );
    end if;
  end loop;

  select count(*) into v_metas_total
  from public.dieta_historico_xp h
  where h.id_usuario = p_usuario and h.origem = 'meta';

  -- Códigos que o usuário cumpre agora
  v_codigos := array_remove(array[
    case when v_pesagens >= 1 then 'primeira_pesagem' end,
    case when v_dias_pesagem >= 10 then 'pesagens_10' end,
    case when v_dias_pesagem >= 30 then 'pesagens_30' end,
    case when v_peso_atual is not null
          and abs(v_peso_atual - v_meta_peso) <= 0.1
          and v_maior_dist >= 1 then 'meta_peso_atingida' end,
    case when v_treinos >= 1 then 'primeiro_treino' end,
    case when v_treinos >= 10 then 'treinos_10' end,
    case when v_treinos >= 50 then 'treinos_50' end,
    case when v_segundos >= 36000 then 'horas_10' end,
    case when v_segundos >= 180000 then 'horas_50' end,
    case when v_tipos >= 4 then 'variedade_4' end,
    case when v_melhor_seq >= 3 then 'sequencia_3' end,
    case when v_melhor_seq >= 7 then 'sequencia_7' end,
    case when v_melhor_seq >= 30 then 'sequencia_30' end,
    case when v_metas_total >= 1 then 'primeira_meta' end,
    case when v_metas_total >= 10 then 'metas_10' end
  ], null);

  -- Desbloqueia o que falta e credita o XP da conquista (uma única vez)
  for r in
    select c.id, c.nome, coalesce(c.xp_recompensa, 0) as xp
    from public.dieta_conquistas c
    where coalesce(c.ativa, true)
      and c.codigo = any (v_codigos)
      and not exists (
        select 1 from public.dieta_usuario_conquistas u
        where u.id_usuario = p_usuario and u.id_conquista = c.id
      )
  loop
    insert into public.dieta_usuario_conquistas (id, id_usuario, id_conquista, desbloqueada_em)
    values (gen_random_uuid(), p_usuario, r.id, now());

    if r.xp > 0 then
      insert into public.dieta_historico_xp (id, id_usuario, pontos, origem, referencia_id, chave_evento, descricao, created_at)
      select gen_random_uuid(), p_usuario, r.xp, 'conquista', r.id::text,
             'conquista:' || p_usuario || ':' || r.id::text, left('Conquista: ' || r.nome, 120), now()
      where not exists (
        select 1 from public.dieta_historico_xp h
        where h.id_usuario = p_usuario and h.origem = 'conquista' and h.referencia_id = r.id::text
      );
    end if;
  end loop;
end;
$$;

-- ─── 4. Gatilhos ───────────────────────────────────────────────────────────
create or replace function public.dieta_conquistas_gatilho()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.dieta_avaliar_conquistas(new.id_usuario);
  return null;
end;
$$;

drop trigger if exists dieta_conquistas_peso on public."Peso";
create trigger dieta_conquistas_peso
  after insert or update on public."Peso"
  for each row execute function public.dieta_conquistas_gatilho();

drop trigger if exists dieta_conquistas_exercicio on public."Exercicio";
create trigger dieta_conquistas_exercicio
  after insert or update on public."Exercicio"
  for each row execute function public.dieta_conquistas_gatilho();

drop trigger if exists dieta_conquistas_metas on public.dieta_metas;
create trigger dieta_conquistas_metas
  after insert or update on public.dieta_metas
  for each row execute function public.dieta_conquistas_gatilho();

drop trigger if exists dieta_conquistas_perfil on public.dieta_perfil;
create trigger dieta_conquistas_perfil
  after insert or update on public.dieta_perfil
  for each row execute function public.dieta_conquistas_gatilho();

revoke all on function public.dieta_registro_valido(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.dieta_avaliar_conquistas(text) from public, anon, authenticated;
revoke all on function public.dieta_conquistas_gatilho() from public, anon, authenticated;

-- ─── 5. Permissões das tabelas de conquistas ───────────────────────────────
alter table public.dieta_conquistas enable row level security;
alter table public.dieta_usuario_conquistas enable row level security;

do $$
declare p record;
begin
  for p in select tablename, policyname from pg_policies
           where schemaname = 'public'
             and tablename in ('dieta_conquistas', 'dieta_usuario_conquistas')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end;
$$;

create policy dieta_conquistas_leitura
  on public.dieta_conquistas
  for select to authenticated
  using (true);

create policy dieta_usuario_conquistas_leitura_propria
  on public.dieta_usuario_conquistas
  for select to authenticated
  using (id_usuario = (select auth.uid())::text);

revoke insert, update, delete on public.dieta_conquistas from anon, authenticated;
revoke insert, update, delete on public.dieta_usuario_conquistas from anon, authenticated;

-- ─── 6. Garantias contra duplicidade ───────────────────────────────────────
delete from public.dieta_usuario_conquistas a
using public.dieta_usuario_conquistas b
where a.id_usuario = b.id_usuario
  and a.id_conquista = b.id_conquista
  and (coalesce(a.desbloqueada_em, '-infinity'), a.id::text) > (coalesce(b.desbloqueada_em, '-infinity'), b.id::text);

create unique index if not exists dieta_usuario_conquistas_unica
  on public.dieta_usuario_conquistas (id_usuario, id_conquista);

delete from public.dieta_historico_xp a
using public.dieta_historico_xp b
where a.id_usuario = b.id_usuario
  and a.origem = b.origem
  and a.referencia_id = b.referencia_id
  and a.origem in ('meta', 'conquista')
  and (coalesce(a.created_at, '-infinity'), a.id::text) > (coalesce(b.created_at, '-infinity'), b.id::text);

create unique index if not exists dieta_historico_xp_meta_conquista_unico
  on public.dieta_historico_xp (id_usuario, origem, referencia_id)
  where origem in ('meta', 'conquista');

-- ─── 7. Avalia quem já tem registros ───────────────────────────────────────
select public.dieta_avaliar_conquistas(u.id_usuario)
from (
  select id_usuario from public."Peso" where id_usuario is not null
  union
  select id_usuario from public."Exercicio" where id_usuario is not null
  union
  select id_usuario from public.dieta_metas where id_usuario is not null
  union
  select id_usuario from public.dieta_perfil where id_usuario is not null
) u;

commit;

-- ─── 8. Conferência ────────────────────────────────────────────────────────
-- Deve mostrar 15 conquistas no catálogo (ou mais, se você já tinha outras)
-- e os gatilhos dieta_conquistas_* e dieta_xp_*.
select 'conquistas no catálogo' as item, count(*)::text as valor from public.dieta_conquistas
union all
select 'gatilho: ' || event_object_table::text, trigger_name::text
from information_schema.triggers
where event_object_schema = 'public'
  and event_object_table in ('Peso', 'Exercicio', 'dieta_metas', 'dieta_perfil')
group by event_object_table, trigger_name
order by 1, 2;
