-- ============================================================================
-- Dieta · Etapa 15 · Código de barras no catálogo de alimentos
-- ----------------------------------------------------------------------------
-- PRÉ-REQUISITO: já ter rodado o 09-catalogo-alimentos.sql.
-- COMO APLICAR: Supabase > SQL Editor > New query > cole este arquivo inteiro > Run.
-- Pode rodar mais de uma vez sem problema.
--
-- O QUE FAZ
--   - Adiciona a coluna opcional codigo_barras (8 a 14 dígitos, EAN/UPC).
--   - Um mesmo código só pode existir uma vez no catálogo (o segundo a ler o
--     produto já encontra o cadastro do primeiro).
--   - As regras de acesso do catálogo NÃO mudam: todos leem; só quem cadastrou edita.
-- ============================================================================

begin;

alter table public.dieta_catalogo_alimentos
  add column if not exists codigo_barras text;

alter table public.dieta_catalogo_alimentos
  drop constraint if exists dieta_catalogo_codigo_barras_formato;
alter table public.dieta_catalogo_alimentos
  add constraint dieta_catalogo_codigo_barras_formato
  check (codigo_barras is null or codigo_barras ~ '^[0-9]{8,14}$');

create unique index if not exists dieta_catalogo_codigo_barras_unico
  on public.dieta_catalogo_alimentos (codigo_barras)
  where codigo_barras is not null;

commit;

-- Conferência: deve mostrar a coluna codigo_barras.
select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'dieta_catalogo_alimentos' and column_name = 'codigo_barras';
