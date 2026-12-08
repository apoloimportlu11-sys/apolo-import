-- Fase A — Solo políticas y flag RLS (lo que aún falta)
-- Pegar en Supabase → SQL Editor → Run → copiar/pegar resultado aquí.

-- A) RLS encendido
select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in (
    'users','customers','customer_assignments','customer_locations',
    'sales_visits','orders','order_lines','order_status_history',
    'delivery_routes','route_stops','customer_workbooks',
    'pick_lists','pick_list_lines','field_routes','field_route_stops',
    'account_activation_tokens'
  )
order by 1;

-- B) Políticas (esto es lo crítico para aplicar 006/008)
select tablename, policyname, permissive, roles::text, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'users','customers','customer_assignments','customer_locations',
    'sales_visits','orders','order_lines','order_status_history',
    'delivery_routes','route_stops','customer_workbooks',
    'pick_lists','pick_list_lines','field_routes','field_route_stops',
    'account_activation_tokens'
  )
order by tablename, policyname;
