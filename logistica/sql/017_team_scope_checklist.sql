-- Fase C.2 — un solo resultado. Tras aplicar 017.
with expected(name) as (
  values
    ('is_staff_admin'),
    ('is_active_supervisor'),
    ('staff_supervises_user'),
    ('is_crm_manager'),
    ('is_orders_manager'),
    ('seller_can_access_customer'),
    ('crm_can_manage_seller')
),
defs as (
  select
    'is_crm_manager_is_admin_only'::text as name,
    (
      pg_get_functiondef('public.is_crm_manager()'::regprocedure)
      ilike '%is_staff_admin%'
    ) as ok
)
select 'function'::text as kind, e.name, exists (
  select 1 from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = e.name
) as ok
from expected e
union all
select 'check'::text, name, ok from defs
order by 1, 2;
