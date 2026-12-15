-- ============================================================================
-- Dieta · Etapa 09 · Catálogo de alimentos (compartilhado entre usuários)
-- ----------------------------------------------------------------------------
-- PRÉ-REQUISITO: ter rodado antes o arquivo 08-alimentacao.sql.
-- COMO APLICAR: Supabase > SQL Editor > New query > cole este arquivo inteiro > Run.
-- Pode rodar mais de uma vez sem problema.
--
-- O QUE FAZ
--   1. Cria dieta_catalogo_alimentos: valores nutricionais por 100 g (ou 100 ml)
--      e uma porção opcional (ex.: "1 unidade" = 50 g).
--   2. Base inicial (origem 'base'): ~150 alimentos comuns com valores de
--      REFERÊNCIA APROXIMADOS (baseados na TACO/UNICAMP e rótulos usuais).
--   3. Usuários cadastram alimentos novos (origem 'comunidade'), visíveis para
--      todos na hora. Só quem cadastrou edita/exclui. A base ninguém altera pelo app.
--   4. Nome duplicado é bloqueado (comparação sem acento/maiúsculas).
--   5. Limite: 30 cadastros por usuário a cada 24 h.
--   6. dieta_alimentos ganha id_catalogo e gramas (o registro guarda uma cópia dos
--      valores; corrigir o catálogo não altera o que já foi comido).
-- ============================================================================

begin;

-- ─── 1. Normalização de nomes (sem acento, minúsculas, espaços simples) ────
create or replace function public.dieta_normalizar_nome(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
    lower(translate(coalesce(p, ''),
      'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
      'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN')),
    '\s+', ' ', 'g'));
$$;

-- ─── 2. Tabela ─────────────────────────────────────────────────────────────
create table if not exists public.dieta_catalogo_alimentos (
  id                 uuid         primary key default gen_random_uuid(),
  nome               text         not null check (char_length(btrim(nome)) between 2 and 80),
  nome_busca         text         not null,
  categoria          text         not null default 'outros'
                     check (categoria in ('cereais', 'leguminosas', 'carnes', 'peixes', 'ovos', 'laticinios',
                                          'frutas', 'vegetais', 'oleaginosas', 'oleos', 'doces', 'bebidas',
                                          'preparacoes', 'industrializados', 'outros')),
  unidade            text         not null default 'g' check (unidade in ('g', 'ml')),
  kcal_100           numeric(6,1) not null check (kcal_100 between 0 and 900),
  proteinas_100      numeric(5,1) check (proteinas_100 is null or proteinas_100 between 0 and 100),
  carboidratos_100   numeric(5,1) check (carboidratos_100 is null or carboidratos_100 between 0 and 100),
  gorduras_100       numeric(5,1) check (gorduras_100 is null or gorduras_100 between 0 and 100),
  porcao_nome        text         check (porcao_nome is null or char_length(btrim(porcao_nome)) between 1 and 40),
  porcao_quantidade  numeric(6,1) check (porcao_quantidade is null or porcao_quantidade between 0.1 and 2000),
  origem             text         not null default 'comunidade' check (origem in ('base', 'comunidade')),
  criado_por         text,
  created_at         timestamptz  not null default now(),
  updated_at         timestamptz,
  constraint dieta_catalogo_macros_ate_100
    check (coalesce(proteinas_100, 0) + coalesce(carboidratos_100, 0) + coalesce(gorduras_100, 0) <= 100.5),
  constraint dieta_catalogo_porcao_completa
    check ((porcao_nome is null) = (porcao_quantidade is null)),
  constraint dieta_catalogo_comunidade_tem_autor
    check (origem = 'base' or criado_por is not null)
);

create unique index if not exists dieta_catalogo_nome_unico
  on public.dieta_catalogo_alimentos (nome_busca);

create index if not exists dieta_catalogo_autor
  on public.dieta_catalogo_alimentos (criado_por, created_at desc);

-- ─── 3. Regras automáticas (nome, autoria, limite diário) ──────────────────
create or replace function public.dieta_catalogo_antes()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid text := (select auth.uid())::text;
  v_qtd int;
begin
  new.nome := btrim(regexp_replace(new.nome, '\s+', ' ', 'g'));
  new.nome_busca := public.dieta_normalizar_nome(new.nome);
  new.porcao_nome := nullif(btrim(coalesce(new.porcao_nome, '')), '');

  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := null;
    if v_uid is not null then
      -- Inserção feita pelo app: sempre comunidade, sempre em nome de quem está logado.
      new.origem := 'comunidade';
      new.criado_por := v_uid;
      select count(*) into v_qtd
      from public.dieta_catalogo_alimentos c
      where c.criado_por = v_uid and c.created_at > now() - interval '24 hours';
      if v_qtd >= 30 then
        raise exception 'LIMITE_CATALOGO: limite de 30 alimentos cadastrados por dia';
      end if;
    end if;
  else
    -- Autoria e origem nunca mudam.
    new.origem := old.origem;
    new.criado_por := old.criado_por;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists dieta_catalogo_antes on public.dieta_catalogo_alimentos;
create trigger dieta_catalogo_antes
  before insert or update on public.dieta_catalogo_alimentos
  for each row execute function public.dieta_catalogo_antes();

-- ─── 4. Segurança ──────────────────────────────────────────────────────────
alter table public.dieta_catalogo_alimentos enable row level security;

do $$
declare p record;
begin
  for p in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'dieta_catalogo_alimentos'
  loop
    execute format('drop policy %I on public.dieta_catalogo_alimentos', p.policyname);
  end loop;
end;
$$;

create policy dieta_catalogo_leitura on public.dieta_catalogo_alimentos
  for select to authenticated
  using (true);

create policy dieta_catalogo_cadastro on public.dieta_catalogo_alimentos
  for insert to authenticated
  with check (origem = 'comunidade' and criado_por = (select auth.uid())::text);

create policy dieta_catalogo_edicao on public.dieta_catalogo_alimentos
  for update to authenticated
  using (origem = 'comunidade' and criado_por = (select auth.uid())::text)
  with check (origem = 'comunidade' and criado_por = (select auth.uid())::text);

create policy dieta_catalogo_exclusao on public.dieta_catalogo_alimentos
  for delete to authenticated
  using (origem = 'comunidade' and criado_por = (select auth.uid())::text);

revoke all on public.dieta_catalogo_alimentos from anon;
grant select, insert, update, delete on public.dieta_catalogo_alimentos to authenticated;

-- ─── 5. Vínculo do registro com o catálogo ─────────────────────────────────
alter table public.dieta_alimentos
  add column if not exists id_catalogo uuid
  references public.dieta_catalogo_alimentos (id) on delete set null;

alter table public.dieta_alimentos
  add column if not exists gramas numeric(7,1)
  check (gramas is null or (gramas > 0 and gramas <= 5000));

-- ─── 6. Base inicial (valores aproximados por 100 g / 100 ml) ─────────────
-- Colunas: nome, categoria, unidade, kcal, proteínas, carboidratos, gorduras, porção, quantidade da porção
insert into public.dieta_catalogo_alimentos
  (nome, categoria, unidade, kcal_100, proteinas_100, carboidratos_100, gorduras_100, porcao_nome, porcao_quantidade, origem)
select v.nome, v.categoria, v.unidade, v.kcal, v.p, v.c, v.g, v.porcao, v.qtd, 'base'
from (values
  -- Cereais, pães e tubérculos
  ('Arroz branco cozido',              'cereais',     'g', 128, 2.5, 28.1, 0.2, '1 colher de servir', 45),
  ('Arroz integral cozido',            'cereais',     'g', 124, 2.6, 25.8, 1.0, '1 colher de servir', 45),
  ('Macarrão cozido',                  'cereais',     'g', 157, 5.8, 30.9, 0.9, '1 pegador', 110),
  ('Aveia em flocos',                  'cereais',     'g', 394, 13.9, 66.6, 8.5, '1 colher de sopa', 15),
  ('Granola',                          'cereais',     'g', 421, 10.0, 64.0, 14.0, '1 colher de sopa', 10),
  ('Farinha de mandioca',              'cereais',     'g', 361, 1.2, 89.2, 0.3, '1 colher de sopa', 16),
  ('Farofa pronta',                    'cereais',     'g', 406, 2.1, 80.3, 9.1, '1 colher de sopa', 15),
  ('Cuscuz de milho cozido',           'cereais',     'g', 113, 2.2, 25.3, 0.7, '1 fatia', 70),
  ('Tapioca (goma hidratada)',         'cereais',     'g', 240, 0.0, 59.0, 0.0, '1 tapioca média', 60),
  ('Milho verde em conserva',          'cereais',     'g', 98, 3.2, 17.1, 2.3, '1 colher de sopa', 24),
  ('Pipoca com óleo e sal',            'cereais',     'g', 448, 9.9, 70.3, 15.9, '1 xícara', 10),
  ('Pão francês',                      'cereais',     'g', 300, 8.0, 58.6, 3.1, '1 unidade', 50),
  ('Pão de forma tradicional',         'cereais',     'g', 253, 12.0, 44.1, 2.7, '1 fatia', 25),
  ('Pão de forma integral',            'cereais',     'g', 253, 9.4, 49.9, 3.7, '1 fatia', 25),
  ('Pão de queijo assado',             'cereais',     'g', 363, 5.1, 34.2, 24.6, '1 unidade média', 25),
  ('Biscoito cream cracker',           'cereais',     'g', 432, 10.1, 68.7, 14.4, '1 unidade', 6),
  ('Biscoito maisena',                 'cereais',     'g', 443, 8.1, 75.2, 12.0, '1 unidade', 5),
  ('Batata inglesa cozida',            'cereais',     'g', 52, 1.2, 11.9, 0.0, '1 unidade média', 140),
  ('Batata frita (palito)',            'cereais',     'g', 267, 5.0, 35.6, 13.1, '1 porção média', 100),
  ('Batata-doce cozida',               'cereais',     'g', 77, 0.6, 18.4, 0.1, '1 unidade média', 150),
  ('Mandioca cozida',                  'cereais',     'g', 125, 0.6, 30.1, 0.3, '1 pedaço', 100),
  ('Mandioca frita',                   'cereais',     'g', 300, 1.4, 50.3, 11.2, '1 porção', 100),
  ('Inhame cozido',                    'cereais',     'g', 97, 2.1, 23.2, 0.1, '1 pedaço', 100),
  -- Leguminosas
  ('Feijão carioca cozido',            'leguminosas', 'g', 76, 4.8, 13.6, 0.5, '1 concha', 100),
  ('Feijão preto cozido',              'leguminosas', 'g', 77, 4.5, 14.0, 0.5, '1 concha', 100),
  ('Lentilha cozida',                  'leguminosas', 'g', 93, 6.3, 16.3, 0.5, '1 concha', 100),
  ('Grão-de-bico cozido',              'leguminosas', 'g', 164, 8.9, 27.4, 2.6, '1 colher de sopa', 22),
  ('Ervilha em conserva',              'leguminosas', 'g', 74, 4.6, 13.4, 0.4, '1 colher de sopa', 20),
  ('Feijoada',                         'leguminosas', 'g', 117, 8.7, 11.6, 6.5, '1 concha', 150),
  ('Feijão tropeiro',                  'leguminosas', 'g', 152, 10.2, 19.6, 6.8, '1 colher de servir', 60),
  -- Carnes
  ('Peito de frango grelhado',         'carnes',      'g', 159, 32.0, 0.0, 2.5, '1 filé médio', 100),
  ('Peito de frango cozido desfiado',  'carnes',      'g', 163, 31.5, 0.0, 3.2, '1 colher de sopa', 20),
  ('Coxa de frango assada com pele',   'carnes',      'g', 215, 28.5, 0.0, 10.4, '1 unidade (sem osso)', 70),
  ('Carne moída refogada',             'carnes',      'g', 212, 26.7, 0.0, 10.9, '1 colher de sopa', 25),
  ('Patinho grelhado',                 'carnes',      'g', 219, 35.9, 0.0, 7.3, '1 bife médio', 100),
  ('Alcatra grelhada',                 'carnes',      'g', 241, 31.9, 0.0, 11.6, '1 bife médio', 100),
  ('Contrafilé grelhado',              'carnes',      'g', 278, 32.4, 0.0, 15.5, '1 bife médio', 100),
  ('Picanha grelhada',                 'carnes',      'g', 289, 26.4, 0.0, 19.5, '1 fatia', 100),
  ('Costela bovina assada',            'carnes',      'g', 373, 28.8, 0.0, 27.7, '1 pedaço', 100),
  ('Carne de panela (acém)',           'carnes',      'g', 215, 27.3, 0.0, 10.9, '1 pedaço', 100),
  ('Fígado bovino grelhado',           'carnes',      'g', 225, 29.9, 4.2, 9.0, '1 bife', 100),
  ('Lombo de porco assado',            'carnes',      'g', 210, 35.7, 0.0, 6.4, '1 fatia', 100),
  ('Bisteca de porco grelhada',        'carnes',      'g', 280, 28.9, 0.0, 17.4, '1 unidade', 100),
  ('Linguiça toscana grelhada',        'carnes',      'g', 296, 23.2, 0.0, 21.9, '1 gomo', 80),
  ('Bacon frito',                      'carnes',      'g', 541, 37.0, 1.4, 42.0, '1 fatia', 10),
  ('Hambúrguer bovino grelhado',       'carnes',      'g', 210, 13.2, 11.3, 12.4, '1 unidade', 56),
  ('Salsicha',                         'carnes',      'g', 257, 12.0, 5.7, 20.6, '1 unidade', 50),
  ('Presunto',                         'carnes',      'g', 94, 14.3, 2.1, 2.7, '1 fatia', 15),
  ('Peito de peru defumado',           'carnes',      'g', 100, 17.0, 3.0, 2.0, '1 fatia', 15),
  ('Mortadela',                        'carnes',      'g', 269, 12.0, 5.8, 21.6, '1 fatia', 15),
  -- Peixes e frutos do mar
  ('Tilápia grelhada',                 'peixes',      'g', 128, 26.2, 0.0, 2.7, '1 filé', 100),
  ('Salmão grelhado',                  'peixes',      'g', 229, 23.9, 0.0, 14.0, '1 filé', 100),
  ('Merluza assada',                   'peixes',      'g', 122, 26.6, 0.0, 0.9, '1 filé', 100),
  ('Atum em conserva (óleo)',          'peixes',      'g', 166, 26.2, 0.0, 6.0, '1 lata drenada', 120),
  ('Atum em conserva (água)',          'peixes',      'g', 116, 25.5, 0.0, 0.8, '1 lata drenada', 120),
  ('Sardinha em conserva (óleo)',      'peixes',      'g', 285, 15.9, 0.0, 24.0, '1 lata drenada', 84),
  ('Camarão cozido',                   'peixes',      'g', 90, 19.0, 0.0, 1.0, '1 porção', 100),
  -- Ovos
  ('Ovo cozido',                       'ovos',        'g', 146, 13.3, 0.6, 9.5, '1 unidade', 50),
  ('Ovo frito',                        'ovos',        'g', 240, 15.6, 1.2, 18.6, '1 unidade', 50),
  ('Ovo mexido',                       'ovos',        'g', 160, 11.0, 1.5, 12.0, '1 porção (2 ovos)', 100),
  ('Clara de ovo cozida',              'ovos',        'g', 52, 11.0, 0.7, 0.2, '1 unidade', 33),
  -- Leite e derivados
  ('Leite integral',                   'laticinios',  'ml', 61, 2.9, 4.3, 3.2, '1 copo', 200),
  ('Leite semidesnatado',              'laticinios',  'ml', 46, 3.2, 4.8, 1.5, '1 copo', 200),
  ('Leite desnatado',                  'laticinios',  'ml', 35, 3.4, 4.9, 0.2, '1 copo', 200),
  ('Iogurte natural integral',         'laticinios',  'g', 51, 4.1, 1.9, 3.0, '1 pote', 170),
  ('Iogurte natural desnatado',        'laticinios',  'g', 41, 3.8, 5.8, 0.3, '1 pote', 170),
  ('Iogurte de frutas',                'laticinios',  'g', 70, 2.7, 9.7, 2.3, '1 pote', 170),
  ('Queijo muçarela',                  'laticinios',  'g', 330, 22.6, 3.0, 25.2, '1 fatia', 15),
  ('Queijo minas frescal',             'laticinios',  'g', 264, 17.4, 3.2, 20.2, '1 fatia', 30),
  ('Queijo prato',                     'laticinios',  'g', 360, 22.7, 1.9, 29.1, '1 fatia', 15),
  ('Queijo parmesão ralado',           'laticinios',  'g', 453, 35.6, 1.7, 33.5, '1 colher de sopa', 10),
  ('Requeijão cremoso',                'laticinios',  'g', 257, 9.6, 2.4, 23.4, '1 colher de sopa', 30),
  ('Ricota',                           'laticinios',  'g', 140, 12.6, 3.8, 8.1, '1 fatia', 30),
  ('Manteiga com sal',                 'laticinios',  'g', 726, 0.4, 0.1, 82.4, '1 colher de chá', 5),
  ('Leite condensado',                 'laticinios',  'g', 313, 7.7, 57.0, 6.7, '1 colher de sopa', 20),
  ('Creme de leite',                   'laticinios',  'g', 221, 1.5, 4.5, 22.5, '1 colher de sopa', 15),
  ('Whey protein (pó)',                'laticinios',  'g', 400, 75.0, 10.0, 6.0, '1 scoop', 30),
  -- Frutas
  ('Banana prata',                     'frutas',      'g', 98, 1.3, 26.0, 0.1, '1 unidade média', 70),
  ('Banana nanica',                    'frutas',      'g', 92, 1.4, 23.8, 0.1, '1 unidade média', 100),
  ('Maçã com casca',                   'frutas',      'g', 56, 0.3, 15.2, 0.0, '1 unidade média', 130),
  ('Laranja pera',                     'frutas',      'g', 37, 1.0, 8.9, 0.1, '1 unidade', 140),
  ('Tangerina (mexerica)',             'frutas',      'g', 38, 0.8, 9.6, 0.1, '1 unidade', 135),
  ('Mamão papaia',                     'frutas',      'g', 40, 0.5, 10.4, 0.1, 'meia unidade', 150),
  ('Melancia',                         'frutas',      'g', 33, 0.9, 8.1, 0.0, '1 fatia média', 200),
  ('Melão',                            'frutas',      'g', 29, 0.7, 7.5, 0.0, '1 fatia', 100),
  ('Abacaxi',                          'frutas',      'g', 48, 0.9, 12.3, 0.1, '1 fatia', 75),
  ('Manga',                            'frutas',      'g', 72, 0.4, 19.4, 0.2, 'meia unidade', 150),
  ('Uva',                              'frutas',      'g', 53, 0.7, 13.6, 0.2, '10 uvas', 80),
  ('Morango',                          'frutas',      'g', 30, 0.9, 6.8, 0.3, '10 unidades', 120),
  ('Abacate',                          'frutas',      'g', 96, 1.2, 6.0, 8.4, '1 colher de sopa', 30),
  ('Goiaba',                           'frutas',      'g', 54, 1.1, 13.0, 0.4, '1 unidade', 170),
  ('Pera',                             'frutas',      'g', 53, 0.6, 14.0, 0.1, '1 unidade', 130),
  ('Kiwi',                             'frutas',      'g', 51, 1.3, 11.5, 0.6, '1 unidade', 75),
  ('Açaí (polpa sem açúcar)',          'frutas',      'g', 58, 0.8, 6.2, 3.9, '1 pacote', 100),
  ('Açaí na tigela (com xarope)',      'frutas',      'g', 110, 0.7, 21.5, 3.7, '1 tigela média', 300),
  -- Verduras e legumes
  ('Alface',                           'vegetais',    'g', 11, 1.3, 1.7, 0.2, '3 folhas', 30),
  ('Tomate',                           'vegetais',    'g', 15, 1.1, 3.1, 0.2, '1 unidade', 100),
  ('Cenoura crua',                     'vegetais',    'g', 34, 1.3, 7.7, 0.2, '1 unidade média', 80),
  ('Cenoura cozida',                   'vegetais',    'g', 30, 0.8, 6.7, 0.2, '1 colher de sopa', 25),
  ('Brócolis cozido',                  'vegetais',    'g', 25, 2.1, 4.4, 0.5, '1 xícara', 80),
  ('Couve refogada',                   'vegetais',    'g', 90, 1.7, 8.7, 6.6, '1 colher de sopa', 20),
  ('Abobrinha cozida',                 'vegetais',    'g', 15, 1.1, 3.0, 0.2, '1 colher de sopa', 30),
  ('Abóbora cabotiá cozida',           'vegetais',    'g', 48, 1.4, 10.8, 0.7, '1 pedaço', 100),
  ('Beterraba cozida',                 'vegetais',    'g', 32, 1.3, 7.2, 0.1, '1 colher de sopa', 25),
  ('Pepino',                           'vegetais',    'g', 10, 0.9, 2.0, 0.0, '5 rodelas', 30),
  ('Chuchu cozido',                    'vegetais',    'g', 19, 0.4, 4.8, 0.0, '1 colher de sopa', 25),
  ('Repolho cru',                      'vegetais',    'g', 17, 0.9, 3.9, 0.1, '1 xícara', 70),
  -- Oleaginosas e sementes
  ('Castanha-do-pará',                 'oleaginosas', 'g', 643, 14.5, 15.1, 63.5, '1 unidade', 4),
  ('Castanha de caju torrada',         'oleaginosas', 'g', 570, 18.5, 29.1, 46.3, '1 punhado', 20),
  ('Amêndoa',                          'oleaginosas', 'g', 581, 18.6, 29.5, 47.3, '1 punhado', 20),
  ('Nozes',                            'oleaginosas', 'g', 620, 14.0, 18.4, 59.4, '1 punhado', 20),
  ('Amendoim torrado',                 'oleaginosas', 'g', 606, 22.5, 18.7, 54.0, '1 punhado', 30),
  ('Pasta de amendoim',                'oleaginosas', 'g', 588, 25.0, 20.0, 50.0, '1 colher de sopa', 15),
  ('Chia',                             'oleaginosas', 'g', 486, 16.5, 42.1, 30.7, '1 colher de sopa', 12),
  ('Linhaça',                          'oleaginosas', 'g', 495, 14.1, 43.3, 32.3, '1 colher de sopa', 10),
  -- Óleos, molhos e açúcares
  ('Azeite de oliva',                  'oleos',       'g', 884, 0.0, 0.0, 100.0, '1 colher de sopa', 13),
  ('Óleo de soja',                     'oleos',       'g', 884, 0.0, 0.0, 100.0, '1 colher de sopa', 13),
  ('Margarina',                        'oleos',       'g', 596, 0.0, 0.0, 67.4, '1 colher de chá', 5),
  ('Maionese',                         'oleos',       'g', 302, 0.6, 7.9, 30.5, '1 colher de sopa', 15),
  ('Ketchup',                          'industrializados', 'g', 111, 1.2, 26.0, 0.1, '1 colher de sopa', 15),
  ('Açúcar refinado',                  'doces',       'g', 387, 0.3, 99.5, 0.0, '1 colher de chá', 5),
  ('Mel',                              'doces',       'g', 309, 0.0, 84.0, 0.0, '1 colher de sopa', 20),
  ('Doce de leite',                    'doces',       'g', 306, 5.5, 55.6, 6.0, '1 colher de sopa', 20),
  ('Achocolatado em pó',               'doces',       'g', 401, 4.2, 91.2, 2.2, '1 colher de sopa', 15),
  ('Chocolate ao leite',               'doces',       'g', 540, 7.2, 59.6, 30.3, '1 tablete pequeno', 25),
  ('Chocolate meio amargo',            'doces',       'g', 475, 4.9, 62.4, 29.9, '1 quadrado', 10),
  ('Brigadeiro',                       'doces',       'g', 390, 4.0, 60.0, 15.0, '1 unidade', 20),
  ('Paçoca',                           'doces',       'g', 487, 16.0, 52.4, 26.1, '1 unidade', 20),
  ('Sorvete de creme',                 'doces',       'g', 207, 3.5, 24.0, 11.0, '1 bola', 60),
  ('Biscoito recheado de chocolate',   'doces',       'g', 472, 6.4, 70.5, 19.6, '1 unidade', 13),
  ('Bolo de chocolate',                'doces',       'g', 410, 6.2, 54.7, 18.5, '1 fatia', 60),
  -- Bebidas
  ('Café sem açúcar',                  'bebidas',     'ml', 9, 0.7, 1.5, 0.1, '1 xícara', 50),
  ('Suco de laranja natural',          'bebidas',     'ml', 33, 0.7, 7.6, 0.1, '1 copo', 200),
  ('Suco de uva integral',             'bebidas',     'ml', 63, 0.3, 15.0, 0.0, '1 copo', 200),
  ('Água de coco',                     'bebidas',     'ml', 22, 0.0, 5.3, 0.0, '1 copo', 200),
  ('Refrigerante tipo cola',           'bebidas',     'ml', 42, 0.0, 10.6, 0.0, '1 lata', 350),
  ('Refrigerante zero',                'bebidas',     'ml', 0, 0.0, 0.0, 0.0, '1 lata', 350),
  ('Cerveja pilsen',                   'bebidas',     'ml', 41, 0.3, 3.3, 0.0, '1 lata', 350),
  ('Vinho tinto',                      'bebidas',     'ml', 85, 0.1, 2.6, 0.0, '1 taça', 150),
  -- Preparações e lanches
  ('Coxinha de frango frita',          'preparacoes', 'g', 283, 9.6, 34.5, 11.8, '1 unidade', 80),
  ('Pastel de carne frito',            'preparacoes', 'g', 388, 10.1, 43.8, 20.1, '1 unidade', 80),
  ('Esfiha de carne',                  'preparacoes', 'g', 280, 10.0, 37.0, 10.0, '1 unidade', 60),
  ('Quibe frito',                      'preparacoes', 'g', 254, 14.6, 12.3, 15.8, '1 unidade', 60),
  ('Pizza de muçarela',                'preparacoes', 'g', 270, 11.5, 30.0, 11.8, '1 fatia', 100),
  ('Lasanha à bolonhesa',              'preparacoes', 'g', 166, 9.4, 13.4, 8.4, '1 pedaço', 250),
  ('Estrogonofe de frango',            'preparacoes', 'g', 157, 17.6, 3.0, 8.0, '1 colher de servir', 100),
  ('Purê de batata',                   'preparacoes', 'g', 100, 2.0, 13.0, 4.5, '1 colher de sopa', 40),
  ('Sopa de legumes',                  'preparacoes', 'g', 40, 1.5, 6.0, 1.0, '1 concha', 150),
  ('Misto quente',                     'preparacoes', 'g', 262, 14.0, 26.0, 11.0, '1 unidade', 100),
  ('X-burguer',                        'preparacoes', 'g', 265, 14.0, 25.0, 12.0, '1 unidade', 150)
) as v(nome, categoria, unidade, kcal, p, c, g, porcao, qtd)
on conflict (nome_busca) do nothing;

commit;

-- ─── 7. Conferência ────────────────────────────────────────────────────────
select origem, count(*) as alimentos
from public.dieta_catalogo_alimentos
group by origem
order by origem;
