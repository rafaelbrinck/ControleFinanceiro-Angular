-- ============================================================================
-- Dieta · Etapa 11 · Água (registro, meta diária, XP e conquistas)
-- ----------------------------------------------------------------------------
-- PRÉ-REQUISITO: já ter rodado 07b, 07c, 08, 09 e 10.
-- COMO APLICAR: Supabase > SQL Editor > New query > cole este arquivo inteiro > Run.
-- Pode rodar mais de uma vez sem problema.
--
-- O QUE FAZ
--   1. Cria dieta_agua (cada copo/garrafa registrado, em ml) — cada um só vê o seu.
--   2. dieta_perfil ganha meta_agua_ml (meta diária; sem meta, vale 2000 ml).
--   3. XP: +5 XP por dia em que a meta de água foi atingida.
--      Excluir registros que derrubem o total abaixo da meta retira esse XP.
--   4. Conquistas (categoria Hidratação): primeiro registro, 1 e 7 dias na meta,
--      7 dias seguidos na meta.
--   Mesmas regras: registro lançado até 7 dias depois, sem data futura,
--   "dia" no fuso America/Sao_Paulo. Tudo calculado por gatilhos; o app só lê o XP.
-- ============================================================================

begin;

-- ─── 1. Tabela ─────────────────────────────────────────────────────────────
create table if not exists public.dieta_agua (
  id             uuid        primary key default gen_random_uuid(),
  id_usuario     text        not null,
  data_registro  timestamptz not null default now(),
  ml             integer     not null check (ml between 50 and 2000),
  created_at     timestamptz not null default now()
);

create index if not exists dieta_agua_usuario_data
  on public.dieta_agua (id_usuario, data_registro desc);

-- ─── 2. Segurança: cada um só acessa o que é seu ───────────────────────────
alter table public.dieta_agua enable row level security;

do $$
declare p record;
begin
  for p in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'dieta_agua'
  loop
    execute format('drop policy %I on public.dieta_agua', p.policyname);
  end loop;
end;
$$;

create policy dieta_agua_select on public.dieta_agua
  for select to authenticated
  using (id_usuario = (select auth.uid())::text);

create policy dieta_agua_insert on public.dieta_agua
  for insert to authenticated
  with check (id_usuario = (select auth.uid())::text);

create policy dieta_agua_update on public.dieta_agua
  for update to authenticated
  using (id_usuario = (select auth.uid())::text)
  with check (id_usuario = (select auth.uid())::text);

create policy dieta_agua_delete on public.dieta_agua
  for delete to authenticated
  using (id_usuario = (select auth.uid())::text);

revoke all on public.dieta_agua from anon;
grant select, insert, update, delete on public.dieta_agua to authenticated;

-- ─── 3. Meta diária de água no perfil ──────────────────────────────────────
alter table public.dieta_perfil
  add column if not exists meta_agua_ml integer
  check (meta_agua_ml is null or meta_agua_ml between 500 and 6000);

-- ─── 4. Conquistas novas ───────────────────────────────────────────────────
insert into public.dieta_conquistas
  (id, codigo, nome, descricao, icone, xp_recompensa, categoria, criterio_tipo, criterio_valor, ativa)
select gen_random_uuid(), v.codigo, v.nome, v.descricao, v.icone, v.xp, 'agua', v.criterio_tipo, v.criterio_valor, true
from (values
  ('agua_primeiro',    'Primeiro gole',     'Registre sua primeira água.',                    '💧', 10,  'registros_agua', 1),
  ('agua_meta_1',      'Bem hidratado',     'Bata a meta de água em um dia.',                 '🥤', 20,  'dias_meta_agua', 1),
  ('agua_meta_7',      'Hidratação em dia', 'Bata a meta de água em 7 dias diferentes.',      '🌊', 50,  'dias_meta_agua', 7),
  ('agua_sequencia_7', 'Semana hidratada',  'Bata a meta de água 7 dias seguidos.',           '🏝️', 100, 'sequencia_agua', 7)
) as v(codigo, nome, descricao, icone, xp, criterio_tipo, criterio_valor)
where not exists (select 1 from public.dieta_conquistas c where c.codigo = v.codigo);

-- ─── 5. XP calculado (agora com água) ──────────────────────────────────────
create or replace function public.dieta_xp_calculado(p_usuario text)
returns table (origem text, ref text, pontos int, descricao text, quando timestamptz)
language sql
stable
set search_path = ''
as $$
  with peso as (
    select p.id, coalesce(p.data_registro, p.created_at) as quando
    from public."Peso" p
    where p.id_usuario = p_usuario
      and coalesce(p.data_registro, p.created_at) <= p.created_at + interval '5 minutes'
      and coalesce(p.data_registro, p.created_at) >= p.created_at - interval '7 days'
  ),
  peso_dia as (
    select id, quando,
           row_number() over (
             partition by (quando at time zone 'America/Sao_Paulo')::date
             order by quando, id) as ordem
    from peso
  ),
  exercicio as (
    select e.id,
           coalesce(e.data_registro, e.created_at) as quando,
           greatest(coalesce(e.tempo, 0), 0) as tempo,
           coalesce(nullif(btrim(e.tipo_exercicio), ''), 'Exercício') as tipo
    from public."Exercicio" e
    where e.id_usuario = p_usuario
      and coalesce(e.tempo, 0) > 0
      and coalesce(e.data_registro, e.created_at) <= e.created_at + interval '5 minutes'
      and coalesce(e.data_registro, e.created_at) >= e.created_at - interval '7 days'
  ),
  exercicio_dia as (
    select id, quando, tempo, tipo,
           row_number() over (
             partition by (quando at time zone 'America/Sao_Paulo')::date
             order by quando, id) as ordem
    from exercicio
  ),
  -- Alimentação: 1 lançamento por refeição (tipo) por dia; até 5 por dia.
  alimentacao as (
    select a.tipo_refeicao,
           (a.data_registro at time zone 'America/Sao_Paulo')::date as dia,
           min(a.data_registro) as quando
    from public.dieta_alimentos a
    where a.id_usuario = p_usuario
      and a.data_registro <= a.created_at + interval '5 minutes'
      and a.data_registro >= a.created_at - interval '7 days'
    group by 1, 2
  ),
  -- Água: dia com o total do dia >= meta (perfil) ou 2000 ml se não houver meta.
  meta_agua as (
    select coalesce((
      select pf.meta_agua_ml from public.dieta_perfil pf
      where pf.id_usuario = p_usuario
      order by pf.created_at
      limit 1), 2000) as meta
  ),
  agua as (
    select (w.data_registro at time zone 'America/Sao_Paulo')::date as dia,
           sum(w.ml) as total,
           min(w.data_registro) as quando
    from public.dieta_agua w
    where w.id_usuario = p_usuario
      and w.data_registro <= w.created_at + interval '5 minutes'
      and w.data_registro >= w.created_at - interval '7 days'
    group by 1
  )
  select 'peso'::text, id::text, 10, 'Pesagem registrada'::text, quando
  from peso_dia
  where ordem = 1
  union all
  select 'exercicio'::text, id::text, 20 + (least(tempo, 7200) / 300)::int,
         left(tipo, 60) || ' · ' || (tempo / 60)::text || ' min', quando
  from exercicio_dia
  where ordem <= 2
  union all
  select 'alimentacao'::text, dia::text || ':' || tipo_refeicao, 3,
         case tipo_refeicao
           when 'cafe_manha' then 'Café da manhã registrado'
           when 'almoco' then 'Almoço registrado'
           when 'lanche' then 'Lanche registrado'
           when 'jantar' then 'Jantar registrado'
           when 'ceia' then 'Ceia registrada'
           else 'Refeição registrada'
         end, quando
  from alimentacao
  union all
  select 'agua'::text, agua.dia::text, 5, 'Meta de água do dia', agua.quando
  from agua, meta_agua
  where agua.total >= meta_agua.meta;
$$;

create or replace function public.dieta_recalcular_xp(p_usuario text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_usuario is null then
    return;
  end if;

  -- Serializa recálculos do mesmo usuário (evita lançamentos duplicados).
  perform pg_advisory_xact_lock(hashtext('dieta_xp:' || p_usuario));

  delete from public.dieta_historico_xp h
  where h.id_usuario = p_usuario
    and h.origem in ('peso', 'exercicio', 'alimentacao', 'agua')
    and not exists (
      select 1 from public.dieta_xp_calculado(p_usuario) c
      where c.origem = h.origem and c.ref = h.referencia_id
        and c.pontos = h.pontos and c.descricao is not distinct from h.descricao
    );

  insert into public.dieta_historico_xp (id, id_usuario, pontos, origem, referencia_id, chave_evento, descricao, created_at)
  select gen_random_uuid(), p_usuario, c.pontos, c.origem, c.ref,
         c.origem || ':' || p_usuario || ':' || c.ref, c.descricao, c.quando
  from public.dieta_xp_calculado(p_usuario) c
  where not exists (
    select 1 from public.dieta_historico_xp h
    where h.id_usuario = p_usuario and h.origem = c.origem and h.referencia_id = c.ref
  );
end;
$$;

-- ─── 6. Avaliação de conquistas (agora com água) ───────────────────────────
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
  -- Alimentação (etapa 08B)
  v_refeicoes    int;
  v_dias_alim    int;
  v_seq_alim     int;
  v_dia_completo boolean;
  v_meta_kcal    numeric;
  v_dias_meta    int;
  v_contrib      int;
  d              record;
  -- Água (etapa 11)
  v_agua_regs    int;
  v_agua_meta    int;
  v_agua_dias    int;
  v_agua_seq     int;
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

  -- ── Alimentação (etapa 08B) ──
  select count(*), count(distinct (a.data_registro at time zone v_tz)::date)
    into v_refeicoes, v_dias_alim
  from public.dieta_alimentos a
  where a.id_usuario = p_usuario
    and public.dieta_registro_valido(a.data_registro, a.created_at);

  -- Maior sequência de dias seguidos com alimentação registrada
  with dias as (
    select distinct (a.data_registro at time zone v_tz)::date as dia
    from public.dieta_alimentos a
    where a.id_usuario = p_usuario
      and public.dieta_registro_valido(a.data_registro, a.created_at)
  ),
  grupos as (
    select dia - (row_number() over (order by dia))::int as grupo from dias
  )
  select coalesce(max(qtd), 0) into v_seq_alim
  from (select count(*) as qtd from grupos group by grupo) s;

  -- Dia completo: café da manhã, almoço e jantar no mesmo dia
  select exists (
    select 1
    from public.dieta_alimentos a
    where a.id_usuario = p_usuario
      and a.tipo_refeicao in ('cafe_manha', 'almoco', 'jantar')
      and public.dieta_registro_valido(a.data_registro, a.created_at)
    group by (a.data_registro at time zone v_tz)::date
    having count(distinct a.tipo_refeicao) = 3
  ) into v_dia_completo;

  -- Bônus: dia JÁ ENCERRADO (últimos 7 dias) com 3+ refeições e calorias a até
  -- 10% da meta. +15 XP por dia, uma única vez (mantido mesmo se mudar depois).
  select pf.meta_calorias into v_meta_kcal
  from public.dieta_perfil pf
  where pf.id_usuario = p_usuario
  order by pf.created_at
  limit 1;

  if coalesce(v_meta_kcal, 0) > 0 then
    for d in
      select (a.data_registro at time zone v_tz)::date as dia
      from public.dieta_alimentos a
      where a.id_usuario = p_usuario
        and public.dieta_registro_valido(a.data_registro, a.created_at)
        and (a.data_registro at time zone v_tz)::date <  (now() at time zone v_tz)::date
        and (a.data_registro at time zone v_tz)::date >= (now() at time zone v_tz)::date - 7
      group by 1
      having count(distinct a.tipo_refeicao) >= 3
         and sum(a.calorias) between v_meta_kcal * 0.9 and v_meta_kcal * 1.1
    loop
      insert into public.dieta_historico_xp (id, id_usuario, pontos, origem, referencia_id, chave_evento, descricao, created_at)
      select gen_random_uuid(), p_usuario, 15, 'calorias', d.dia::text,
             'calorias:' || p_usuario || ':' || d.dia::text,
             'Dia dentro da meta de calorias (' || to_char(d.dia, 'DD/MM') || ')', now()
      where not exists (
        select 1 from public.dieta_historico_xp h
        where h.id_usuario = p_usuario and h.origem = 'calorias' and h.referencia_id = d.dia::text
      );
    end loop;
  end if;

  select count(*) into v_dias_meta
  from public.dieta_historico_xp h
  where h.id_usuario = p_usuario and h.origem = 'calorias';

  -- Contribuição com o catálogo compartilhado
  select count(*) into v_contrib
  from public.dieta_catalogo_alimentos ca
  where ca.criado_por = p_usuario and ca.origem = 'comunidade';

  -- ── Água (etapa 11) ──
  select coalesce((
    select pf.meta_agua_ml from public.dieta_perfil pf
    where pf.id_usuario = p_usuario
    order by pf.created_at
    limit 1), 2000) into v_agua_meta;

  select count(*) into v_agua_regs
  from public.dieta_agua w
  where w.id_usuario = p_usuario
    and public.dieta_registro_valido(w.data_registro, w.created_at);

  -- Dias com a meta de água atingida e maior sequência desses dias
  with dias as (
    select (w.data_registro at time zone v_tz)::date as dia
    from public.dieta_agua w
    where w.id_usuario = p_usuario
      and public.dieta_registro_valido(w.data_registro, w.created_at)
    group by 1
    having sum(w.ml) >= v_agua_meta
  ),
  grupos as (
    select dia - (row_number() over (order by dia))::int as grupo from dias
  )
  select (select count(*) from dias),
         coalesce((select max(qtd) from (select count(*) as qtd from grupos group by grupo) s), 0)
    into v_agua_dias, v_agua_seq;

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
    case when v_metas_total >= 10 then 'metas_10' end,
    case when v_refeicoes >= 1 then 'primeira_refeicao' end,
    case when v_dias_alim >= 7 then 'alimentacao_dias_7' end,
    case when v_dias_alim >= 30 then 'alimentacao_dias_30' end,
    case when v_seq_alim >= 7 then 'alimentacao_sequencia_7' end,
    case when v_dia_completo then 'dia_completo' end,
    case when v_dias_meta >= 1 then 'calorias_meta_1' end,
    case when v_dias_meta >= 7 then 'calorias_meta_7' end,
    case when v_contrib >= 1 then 'colaborador_catalogo' end,
    case when v_agua_regs >= 1 then 'agua_primeiro' end,
    case when v_agua_dias >= 1 then 'agua_meta_1' end,
    case when v_agua_dias >= 7 then 'agua_meta_7' end,
    case when v_agua_seq >= 7 then 'agua_sequencia_7' end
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

-- ─── 7. Gatilhos ───────────────────────────────────────────────────────────
drop trigger if exists dieta_xp_agua on public.dieta_agua;
create trigger dieta_xp_agua
  after insert or update or delete on public.dieta_agua
  for each row execute function public.dieta_xp_gatilho();

drop trigger if exists dieta_conquistas_agua on public.dieta_agua;
create trigger dieta_conquistas_agua
  after insert or update on public.dieta_agua
  for each row execute function public.dieta_conquistas_gatilho();

-- Mudar a meta de água recalcula o XP de água.
drop trigger if exists dieta_xp_perfil_agua on public.dieta_perfil;
create trigger dieta_xp_perfil_agua
  after insert or update of meta_agua_ml on public.dieta_perfil
  for each row execute function public.dieta_xp_gatilho();

revoke all on function public.dieta_xp_calculado(text) from public, anon, authenticated;
revoke all on function public.dieta_recalcular_xp(text) from public, anon, authenticated;
revoke all on function public.dieta_avaliar_conquistas(text) from public, anon, authenticated;

-- ─── 8. Garantia contra duplicidade ────────────────────────────────────────
create unique index if not exists dieta_historico_xp_agua_unico
  on public.dieta_historico_xp (id_usuario, origem, referencia_id)
  where origem = 'agua';

commit;

-- ─── 9. Conferência ────────────────────────────────────────────────────────
-- Deve mostrar 4 regras de acesso, 4 conquistas de água e 3 gatilhos novos.
select 'regra: ' || policyname::text as item, cmd::text as valor
from pg_policies where schemaname = 'public' and tablename = 'dieta_agua'
union all
select 'conquistas de água', count(*)::text from public.dieta_conquistas where categoria = 'agua'
union all
select 'gatilho: ' || event_object_table::text, trigger_name::text
from information_schema.triggers
where event_object_schema = 'public'
  and trigger_name in ('dieta_xp_agua', 'dieta_conquistas_agua', 'dieta_xp_perfil_agua')
group by event_object_table, trigger_name
order by 1, 2;
