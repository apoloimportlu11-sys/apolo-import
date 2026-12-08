-- Un solo resultado (checklist). Run y pegar CSV completo.
with expected_fns(name) as (
  values
    ('is_crm_manager'),
    ('is_active_vendor'),
    ('seller_can_access_customer'),
    ('is_crm_seller'),
    ('is_orders_manager'),
    ('is_warehouse_ops'),
    ('order_readable'),
    ('order_owned_by_current_vendor'),
    ('vendor_order_update_ok'),
    ('pick_list_accessible'),
    ('crm_create_my_establishment'),
    ('crm_manager_patch_customer_admin'),
    ('customers_vendor_before_insert'),
    ('customers_vendor_before_update'),
    ('customers_after_insert_assignment'),
    ('customers_sheet_extra_key_forbidden'),
    ('customers_sheet_extra_rejects_admin_keys')
),
expected_trigs(name) as (
  values
    ('trg_customers_vendor_before_insert'),
    ('trg_customers_after_insert_assignment'),
    ('trg_customers_vendor_before_update')
),
fn as (
  select e.name, exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = e.name
  ) as ok
  from expected_fns e
),
trg as (
  select e.name, exists (
    select 1
    from pg_trigger t
    where t.tgrelid = 'public.customers'::regclass
      and not t.tgisinternal
      and t.tgname = e.name
  ) as ok
  from expected_trigs e
),
idx as (
  select 'customer_assignments_one_primary_per_customer_idx'::text as name,
         exists (
           select 1 from pg_indexes
           where schemaname = 'public'
             and tablename = 'customer_assignments'
             and indexname = 'customer_assignments_one_primary_per_customer_idx'
         ) as ok
)
select 'function' as kind, name, ok from fn
union all
select 'trigger' as kind, name, ok from trg
union all
select 'index' as kind, name, ok from idx
order by kind, name;
