-- Fase C.1 — checklist post-apply (1 resultado). Pegar CSV.
with expected_tables(name) as (
  values ('staff_teams'), ('staff_team_members')
),
expected_fns(name) as (
  values
    ('is_staff_admin'),
    ('is_active_supervisor'),
    ('staff_in_team'),
    ('staff_shares_team'),
    ('staff_can_manage_team')
),
t as (
  select e.name, exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = e.name
  ) as ok
  from expected_tables e
),
f as (
  select e.name, exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = e.name
  ) as ok
  from expected_fns e
)
select 'table' as kind, name, ok from t
union all
select 'function' as kind, name, ok from f
order by kind, name;
