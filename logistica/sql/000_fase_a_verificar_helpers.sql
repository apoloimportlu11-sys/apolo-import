-- Fase A — Comprobar helpers/triggers de 008 (solo lectura)
-- Pegar en Supabase SQL Editor y devolver el resultado.

-- Funciones esperadas
select p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as args
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'is_crm_manager','is_active_vendor','seller_can_access_customer',
    'is_crm_seller','is_orders_manager','is_warehouse_ops',
    'order_readable','order_owned_by_current_vendor','vendor_order_update_ok',
    'pick_list_accessible','crm_create_my_establishment',
    'crm_manager_patch_customer_admin',
    'customers_vendor_before_insert','customers_vendor_before_update',
    'customers_sheet_extra_key_forbidden','customers_sheet_extra_rejects_admin_keys'
  )
order by 1, 2;

-- Triggers en customers
select tgname, pg_get_triggerdef(oid) as definition
from pg_trigger
where tgrelid = 'public.customers'::regclass
  and not tgisinternal
order by 1;

-- Índice de una primaria por cliente
select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'customer_assignments'
  and indexname = 'customer_assignments_one_primary_per_customer_idx';

-- RLS en customers / users / tokens
select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in ('customers','users','account_activation_tokens');
