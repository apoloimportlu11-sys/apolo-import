-- Sprint 01 Z1/Z2 checklist (1 resultado)
with expected(kind, name) as (
  values
    ('table', 'coverage_zones'),
    ('table', 'coverage_zone_assignments'),
    ('function', 'coverage_zone_accessible'),
    ('function', 'coverage_zone_manageable')
),
t as (
  select e.kind, e.name, exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = e.name
  ) as ok
  from expected e where e.kind = 'table'
),
f as (
  select e.kind, e.name, exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = e.name
  ) as ok
  from expected e where e.kind = 'function'
),
rls as (
  select 'rls'::text as kind, c.relname as name, c.relrowsecurity as ok
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('coverage_zones', 'coverage_zone_assignments')
)
select kind, name, ok from t
union all
select kind, name, ok from f
union all
select kind, name, ok from rls
order by 1, 2;
