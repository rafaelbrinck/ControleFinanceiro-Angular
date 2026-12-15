-- ============================================================================
-- Dieta · Etapa 12 · Dados para calcular a meta de calorias + meta de proteína
-- ----------------------------------------------------------------------------
-- COMO APLICAR: Supabase > SQL Editor > New query > cole este arquivo inteiro > Run.
-- Pode rodar mais de uma vez sem problema.
--
-- O QUE FAZ
--   Adiciona ao dieta_perfil (todas opcionais):
--     sexo_biologico ... 'M' ou 'F' (a fórmula de gasto calórico usa)
--     data_nascimento .. para calcular a idade
--     altura_cm ........ 120 a 230
--     nivel_atividade .. sedentario | leve | moderado | alto | muito_alto
--     objetivo_meta .... perder | manter | ganhar
--     meta_proteinas_g . meta diária de proteína (30 a 300 g)
--   As regras de acesso do dieta_perfil não mudam (cada um só vê/edita o seu).
-- ============================================================================

begin;

alter table public.dieta_perfil
  add column if not exists sexo_biologico text
  check (sexo_biologico is null or sexo_biologico in ('M', 'F'));

alter table public.dieta_perfil
  add column if not exists data_nascimento date
  check (data_nascimento is null or data_nascimento >= date '1900-01-01');

alter table public.dieta_perfil
  add column if not exists altura_cm integer
  check (altura_cm is null or altura_cm between 120 and 230);

alter table public.dieta_perfil
  add column if not exists nivel_atividade text
  check (nivel_atividade is null or nivel_atividade in ('sedentario', 'leve', 'moderado', 'alto', 'muito_alto'));

alter table public.dieta_perfil
  add column if not exists objetivo_meta text
  check (objetivo_meta is null or objetivo_meta in ('perder', 'manter', 'ganhar'));

alter table public.dieta_perfil
  add column if not exists meta_proteinas_g integer
  check (meta_proteinas_g is null or meta_proteinas_g between 30 and 300);

commit;

-- ─── Conferência: deve listar as 6 colunas novas ───────────────────────────
select column_name as coluna, data_type as tipo
from information_schema.columns
where table_schema = 'public' and table_name = 'dieta_perfil'
  and column_name in ('sexo_biologico', 'data_nascimento', 'altura_cm', 'nivel_atividade', 'objetivo_meta', 'meta_proteinas_g')
order by column_name;
