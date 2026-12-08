-- Solo funciones (1 resultado). Run y pegar CSV.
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
