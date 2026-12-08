-- Fase F.1 checklist (1 resultado)
with expected_cols(name) as (
  values
    ('checkout_at'),
    ('checkout_lat'),
    ('checkout_lng'),
    ('validation_status'),
    ('validated_by'),
    ('validated_at'),
    ('validation_notes'),
    ('field_route_stop_id'),
    ('evidence_count')
),
cols as (
  select e.name, exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'sales_visits'
      and column_name = e.name
  ) as ok
  from expected_cols e
),
objs as (
  select 'table:visit_evidences'::text as name, exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'visit_evidences'
  ) as ok
  union all
  select 'fn:sales_visit_accessible', exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'sales_visit_accessible'
  )
  union all
  select 'bucket:visit-evidences', exists (
    select 1 from storage.buckets where id = 'visit-evidences'
  )
)
select 'column'::text as kind, name, ok from cols
union all
select 'object', name, ok from objs
order by 1, 2;
