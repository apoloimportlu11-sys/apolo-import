-- Sprint 01 G0 checklist (1 resultado)
with expected(kind, name) as (
  values
    ('table', 'gps_pings'),
    ('table', 'gps_last_positions'),
    ('function', 'gps_pings_upsert_last_position'),
    ('function', 'gps_pings_purge_older_than')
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
    and c.relname in ('gps_pings', 'gps_last_positions')
)
select kind, name, ok from t
union all
select kind, name, ok from f
union all
select kind, name, ok from rls
order by 1, 2;
