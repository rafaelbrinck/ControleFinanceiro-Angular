-- ============================================================================
-- Dieta · Etapa 07B · XP calculado no banco
-- ----------------------------------------------------------------------------
-- COMO APLICAR: Supabase > SQL Editor > New query > cole este arquivo inteiro > Run.
-- Pode rodar mais de uma vez sem problema (o script é idempotente).
--
-- REGRAS DE XP
--   Pesagem ......... +10 XP (conta 1 pesagem por dia)
--   Exercício ....... +20 XP por sessão + 1 XP a cada 5 min (até 120 min)
--                     (contam até 2 sessões por dia)
--   Só ganha XP o registro lançado até 7 dias depois da data da atividade
--   (evita lançar meses retroativos só para farmar XP) e que não esteja no futuro.
--   Editar ou excluir o registro recalcula o XP automaticamente.
--   "Dia" = fuso America/Sao_Paulo.
--
-- SEGURANÇA
--   - O XP é gerado só por gatilhos no banco; o app apenas lê.
--   - dieta_historico_xp fica SOMENTE LEITURA para o usuário (só os próprios lançamentos).
--   - As funções não podem ser chamadas pelo app (execute revogado).
-- ============================================================================

begin;

-- Sua tabela de XP exige "chave_evento" (identificador único do lançamento).
-- Os lançamentos automáticos usam: origem:usuário:referência.

-- ─── 1. Cálculo do XP de um usuário ────────────────────────────────────────
-- Devolve os lançamentos que o usuário DEVERIA ter, a partir dos registros atuais.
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
  )
  select 'peso'::text, id::text, 10, 'Pesagem registrada'::text, quando
  from peso_dia
  where ordem = 1
  union all
  select 'exercicio'::text, id::text, 20 + (least(tempo, 7200) / 300)::int,
         left(tipo, 60) || ' · ' || (tempo / 60)::text || ' min', quando
  from exercicio_dia
  where ordem <= 2;
$$;

-- ─── 1b. Reconciliação: aplica o cálculo no histórico ──────────────────────
-- Remove o que não vale mais e insere o que falta (lançamentos iguais são mantidos).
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
    and h.origem in ('peso', 'exercicio')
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

-- ─── 2. Gatilho em Peso e Exercicio ────────────────────────────────────────
create or replace function public.dieta_xp_gatilho()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.dieta_recalcular_xp(old.id_usuario);
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.id_usuario is distinct from old.id_usuario) then
    perform public.dieta_recalcular_xp(new.id_usuario);
  end if;
  return null;
end;
$$;

drop trigger if exists dieta_xp_peso on public."Peso";
create trigger dieta_xp_peso
  after insert or update or delete on public."Peso"
  for each row execute function public.dieta_xp_gatilho();

drop trigger if exists dieta_xp_exercicio on public."Exercicio";
create trigger dieta_xp_exercicio
  after insert or update or delete on public."Exercicio"
  for each row execute function public.dieta_xp_gatilho();

-- O app não pode chamar as funções diretamente (só os gatilhos).
revoke all on function public.dieta_xp_calculado(text) from public, anon, authenticated;
revoke all on function public.dieta_recalcular_xp(text) from public, anon, authenticated;
revoke all on function public.dieta_xp_gatilho() from public, anon, authenticated;

-- ─── 3. Histórico de XP: somente leitura para o dono ───────────────────────
alter table public.dieta_historico_xp enable row level security;

-- Remove políticas antigas (qualquer uma que permitisse o app gravar XP).
do $$
declare p record;
begin
  for p in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'dieta_historico_xp'
  loop
    execute format('drop policy %I on public.dieta_historico_xp', p.policyname);
  end loop;
end;
$$;

create policy dieta_historico_xp_leitura_propria
  on public.dieta_historico_xp
  for select to authenticated
  using (id_usuario = (select auth.uid())::text);

revoke insert, update, delete on public.dieta_historico_xp from anon, authenticated;

-- ─── 4. Níveis: leitura para usuários logados, sem escrita pelo app ───────
alter table public.dieta_niveis enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies
                 where schemaname = 'public' and tablename = 'dieta_niveis' and cmd in ('SELECT', 'ALL')) then
    create policy dieta_niveis_leitura on public.dieta_niveis for select to authenticated using (true);
  end if;
end;
$$;

revoke insert, update, delete on public.dieta_niveis from anon, authenticated;

-- Níveis iniciais (só se a tabela estiver vazia).
insert into public.dieta_niveis (id, nivel, nome, xp_minimo, icone, descricao)
select gen_random_uuid(), v.nivel, v.nome, v.xp_minimo, v.icone, v.descricao
from (values
  (1,  'Iniciante',     0,    '🌱', 'Todo começo conta.'),
  (2,  'Em movimento',  100,  '👟', 'Os primeiros hábitos estão nascendo.'),
  (3,  'Constante',     300,  '🔥', 'A rotina está pegando.'),
  (4,  'Dedicado',      600,  '💪', 'Você aparece mesmo sem vontade.'),
  (5,  'Determinado',   1000, '⚡', 'Disciplina virou parte de você.'),
  (6,  'Atleta',        1500, '🏃', 'Treinar já é natural.'),
  (7,  'Focado',        2200, '🎯', 'Metas ficaram pequenas.'),
  (8,  'Imparável',     3000, '🏅', 'Nada te tira do ritmo.'),
  (9,  'Elite',         4000, '🏆', 'Poucos chegam até aqui.'),
  (10, 'Lenda',         5500, '👑', 'Referência de constância.')
) as v(nivel, nome, xp_minimo, icone, descricao)
where not exists (select 1 from public.dieta_niveis);

-- ─── 5. Gera o XP dos registros que já existem ─────────────────────────────
delete from public.dieta_historico_xp where origem in ('peso', 'exercicio');

select public.dieta_recalcular_xp(u.id_usuario)
from (
  select distinct id_usuario from public."Peso" where id_usuario is not null
  union
  select distinct id_usuario from public."Exercicio" where id_usuario is not null
) u;

-- Garantia extra contra lançamento duplicado do mesmo registro.
create unique index if not exists dieta_historico_xp_registro_unico
  on public.dieta_historico_xp (id_usuario, origem, referencia_id)
  where origem in ('peso', 'exercicio');

commit;

-- ─── 6. Conferência (o resultado aparece embaixo do editor) ───────────────
-- Deve listar SÓ dieta_xp_peso e dieta_xp_exercicio. Se aparecer outro gatilho,
-- ele pode estar dando XP em dobro: mande a lista para revisão.
select event_object_table as tabela, trigger_name as gatilho
from information_schema.triggers
where event_object_schema = 'public'
  and event_object_table in ('Peso', 'Exercicio', 'dieta_historico_xp')
group by 1, 2
order by 1, 2;
