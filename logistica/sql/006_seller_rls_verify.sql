-- Verificación de 006_seller_rls.sql
-- Ejecutar en el SQL Editor DESPUÉS de 006, como postgres (el editor lo es).
-- Abre una transacción, inserta filas de prueba y termina en ROLLBACK.
-- No deja clientes, visitas, pedidos ni asignaciones nuevas.
--
-- No cubre public.customers ni public.users: esas políticas no se modificaron.
-- Si una comprobación falla, el script lanza una excepción. En ese caso ejecuta ROLLBACK.

select c.relname as table_name,
       p.polname as policy_name,
       p.polcmd as command
from pg_policy p
join pg_class c on c.oid = p.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'customer_assignments',
    'customer_locations',
    'sales_visits',
    'orders',
    'order_lines',
    'order_status_history',
    'customer_workbooks',
    'pick_lists',
    'pick_list_lines'
  )
order by 1, 2;

begin;

do $$
declare
  v_vendor uuid;
  v_admin uuid;
  v_customer_own uuid;
  v_customer_other uuid;
  v_order_other uuid;
  v_seen integer;
begin
  select id into v_vendor
  from public.users
  where role = 'vendor' and coalesce(is_active, true)
  order by created_at
  limit 1;

  select id into v_admin
  from public.users
  where role = 'admin' and coalesce(is_active, true)
  order by created_at
  limit 1;

  if v_vendor is null or v_admin is null then
    raise exception 'Se necesita un usuario vendor y un usuario admin activos';
  end if;

  select id into v_customer_own
  from public.customers
  order by created_at
  limit 1;

  select id into v_customer_other
  from public.customers
  where id is distinct from v_customer_own
  order by created_at
  limit 1;

  if v_customer_own is null or v_customer_other is null then
    raise exception 'Se necesitan dos clientes para separar las carteras';
  end if;

  insert into public.customer_assignments (customer_id, seller_user_id, is_primary)
  values (v_customer_own, v_vendor, true)
  on conflict (customer_id, seller_user_id) do nothing;

  insert into public.customer_assignments (customer_id, seller_user_id, is_primary)
  values (v_customer_other, v_admin, true)
  on conflict (customer_id, seller_user_id) do nothing;

  insert into public.orders (code, customer_id, seller_user_id, status, client_name, total_units)
  values (
    'RLS-TEST-' || substr(gen_random_uuid()::text, 1, 8),
    v_customer_other,
    v_admin,
    'borrador',
    'Pedido de prueba RLS',
    1
  )
  returning id into v_order_other;

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_admin, 'role', 'authenticated')::text,
    true
  );
  execute 'set local role authenticated';

  select count(*) into v_seen
  from public.customer_assignments
  where customer_id in (v_customer_own, v_customer_other);

  if v_seen < 2 then
    raise exception 'FALLO: el admin no ve las dos asignaciones de prueba (vio %)', v_seen;
  end if;

  perform set_config('request.jwt.claim.sub', v_vendor::text, true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_vendor, 'role', 'authenticated')::text,
    true
  );

  select count(*) into v_seen
  from public.customer_assignments
  where seller_user_id = v_admin;

  if v_seen <> 0 then
    raise exception 'FALLO: el vendedor leyó asignaciones ajenas (% filas)', v_seen;
  end if;

  select count(*) into v_seen
  from public.customer_assignments
  where seller_user_id = v_vendor
    and customer_id = v_customer_own;

  if v_seen <> 1 then
    raise exception 'FALLO: el vendedor no ve su propia asignación';
  end if;

  select count(*) into v_seen
  from public.orders
  where id = v_order_other;

  if v_seen <> 0 then
    raise exception 'FALLO: el vendedor leyó un pedido de otro usuario';
  end if;

  begin
    insert into public.sales_visits (customer_id, seller_user_id, outcome)
    values (v_customer_other, v_vendor, 'realizada');
    raise exception 'FALLO: registró una visita en un cliente que no es suyo';
  exception
    when others then
      if sqlerrm like 'FALLO:%' or sqlstate is distinct from '42501' then
        raise;
      end if;
  end;

  begin
    insert into public.sales_visits (customer_id, seller_user_id, outcome)
    values (v_customer_own, v_admin, 'realizada');
    raise exception 'FALLO: registró una visita con la identidad de otro usuario';
  exception
    when others then
      if sqlerrm like 'FALLO:%' or sqlstate is distinct from '42501' then
        raise;
      end if;
  end;

  insert into public.sales_visits (customer_id, seller_user_id, outcome)
  values (v_customer_own, v_vendor, 'realizada');

  begin
    insert into public.orders (code, customer_id, seller_user_id, status, client_name, total_units)
    values (
      'RLS-DENY-' || substr(gen_random_uuid()::text, 1, 8),
      v_customer_other,
      v_vendor,
      'borrador',
      'Cliente no autorizado',
      1
    );
    raise exception 'FALLO: creó un pedido de un cliente fuera de su cartera';
  exception
    when others then
      if sqlerrm like 'FALLO:%' or sqlstate is distinct from '42501' then
        raise;
      end if;
  end;

  begin
    update public.orders
    set notes = 'alterado por otro vendedor'
    where id = v_order_other;

    if found then
      raise exception 'FALLO: modificó un pedido que no es suyo';
    end if;
  exception
    when others then
      if sqlerrm like 'FALLO:%' then
        raise;
      end if;
      if sqlstate is distinct from '42501' then
        raise;
      end if;
  end;

  raise notice 'RLS vendedor: el admin ve ambas carteras; el vendedor solo la suya. ROLLBACK a continuación.';
end $$;

rollback;
