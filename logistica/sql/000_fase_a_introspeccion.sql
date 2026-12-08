-- Fase A — Introspección (SOLO LECTURA)
-- Pegar en Supabase → SQL Editor → Run.
-- No modifica datos ni políticas. Copiar el resultado y devolverlo al agente.

-- 1) RLS encendido / forzado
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

-- 2) Políticas actuales (nombres + condiciones)
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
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

-- 3) Columnas críticas
select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'users','customers','customer_assignments','customer_locations',
    'sales_visits','orders','delivery_routes','route_stops',
    'field_routes','field_route_stops','account_activation_tokens'
  )
order by table_name, ordinal_position;
