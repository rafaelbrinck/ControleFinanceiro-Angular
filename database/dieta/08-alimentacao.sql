-- ============================================================================
-- Dieta · Etapa 08 · Alimentação
-- ----------------------------------------------------------------------------
-- COMO APLICAR: Supabase > SQL Editor > New query > cole este arquivo inteiro > Run.
-- Pode rodar mais de uma vez sem problema.
--
-- O QUE FAZ
--   1. Cria a tabela dieta_alimentos (cada linha = um alimento consumido;
--      a "refeição" é o agrupamento por dia + tipo_refeicao).
--   2. Adiciona dieta_perfil.meta_calorias (meta diária, 800 a 6000 kcal).
--   3. Cada usuário só vê e altera os próprios alimentos (RLS).
-- ============================================================================

begin;

-- ─── 1. Tabela ─────────────────────────────────────────────────────────────
create table if not exists public.dieta_alimentos (
  id             uuid        primary key default gen_random_uuid(),
  id_usuario     text        not null,
  data_registro  timestamptz not null default now(),
  tipo_refeicao  text        not null
                 check (tipo_refeicao in ('cafe_manha', 'almoco', 'lanche', 'jantar', 'ceia')),
  nome           text        not null
                 check (char_length(btrim(nome)) between 1 and 80),
  quantidade     text
                 check (quantidade is null or char_length(quantidade) <= 40),
  calorias       integer     not null
                 check (calorias between 0 and 5000),
  proteinas      numeric(6,1) check (proteinas is null or proteinas between 0 and 1000),
  carboidratos   numeric(6,1) check (carboidratos is null or carboidratos between 0 and 1000),
  gorduras       numeric(6,1) check (gorduras is null or gorduras between 0 and 1000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz
);

create index if not exists dieta_alimentos_usuario_data
  on public.dieta_alimentos (id_usuario, data_registro desc);

-- ─── 2. Segurança: cada um só acessa o que é seu ───────────────────────────
alter table public.dieta_alimentos enable row level security;

do $$
declare p record;
begin
  for p in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'dieta_alimentos'
  loop
    execute format('drop policy %I on public.dieta_alimentos', p.policyname);
  end loop;
end;
$$;

create policy dieta_alimentos_select on public.dieta_alimentos
  for select to authenticated
  using (id_usuario = (select auth.uid())::text);

create policy dieta_alimentos_insert on public.dieta_alimentos
  for insert to authenticated
  with check (id_usuario = (select auth.uid())::text);

create policy dieta_alimentos_update on public.dieta_alimentos
  for update to authenticated
  using (id_usuario = (select auth.uid())::text)
  with check (id_usuario = (select auth.uid())::text);

create policy dieta_alimentos_delete on public.dieta_alimentos
  for delete to authenticated
  using (id_usuario = (select auth.uid())::text);

revoke all on public.dieta_alimentos from anon;
grant select, insert, update, delete on public.dieta_alimentos to authenticated;

-- ─── 3. Meta diária de calorias no perfil ──────────────────────────────────
alter table public.dieta_perfil
  add column if not exists meta_calorias integer
  check (meta_calorias is null or meta_calorias between 800 and 6000);

commit;

-- ─── 4. Conferência ────────────────────────────────────────────────────────
-- Deve listar as 4 regras de acesso (select, insert, update, delete).
select policyname as regra, cmd as operacao
from pg_policies
where schemaname = 'public' and tablename = 'dieta_alimentos'
order by cmd;
