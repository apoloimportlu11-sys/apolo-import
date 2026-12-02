-- Apolo Logística — Fase 0 móvil: RLS del vendedor
-- Ejecutar en Supabase SQL Editor (idempotente).
-- No crea tablas ni columnas. No toca public.customers ni public.users:
-- sus políticas no están en el repositorio y no se pudieron leer en vivo.
--
-- Cada DROP sustituye una política creada por 002/003/004 o por la hoja
-- de clientes. La política vieja es permisiva (OR): si se deja, anula el cierre.

create or replace function public.is_active_vendor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.users u
    where u.id = auth.uid()
      and coalesce(u.is_active, true) = true
      and u.role = 'vendor'
  );
$$;

-- Cartera: asignación explícita o default_seller_id. El manager pasa siempre.
-- SECURITY DEFINER evita que la política vuelva a entrar en el RLS de customers.
create or replace function public.seller_can_access_customer(target_customer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    target_customer_id is not null
    and (
      public.is_crm_manager()
      or exists (
        select 1
        from public.customer_assignments a
        where a.customer_id = target_customer_id
          and a.seller_user_id = auth.uid()
      )
      or exists (
        select 1
        from public.customers c
        where c.id = target_customer_id
          and c.default_seller_id = auth.uid()
      )
    );
$$;

create or replace function public.order_readable(target_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.orders o
    where o.id = target_order_id
      and (
        public.is_warehouse_ops()
        or o.seller_user_id = auth.uid()
      )
  );
$$;

-- Escribir un pedido ya creado: almacén/manager, o el vendedor dueño.
-- Cambiar de cliente solo si el cliente nuevo está en su cartera.
create or replace function public.vendor_order_update_ok(
  target_order_id uuid,
  new_seller uuid,
  new_customer uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_active_vendor()
    and new_seller = auth.uid()
    and exists (
      select 1
      from public.orders o
      where o.id = target_order_id
        and o.seller_user_id = auth.uid()
        and (
          o.customer_id is not distinct from new_customer
          or public.seller_can_access_customer(new_customer)
        )
    );
$$;

create or replace function public.order_owned_by_current_vendor(target_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_active_vendor()
    and exists (
      select 1
      from public.orders o
      where o.id = target_order_id
        and o.seller_user_id = auth.uid()
    );
$$;

create or replace function public.pick_list_accessible(target_pick_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.pick_lists p
    where p.id = target_pick_id
      and (
        public.is_warehouse_ops()
        or public.order_owned_by_current_vendor(p.order_id)
      )
  );
$$;

revoke all on function public.is_active_vendor() from public, anon;
revoke all on function public.seller_can_access_customer(uuid) from public, anon;
revoke all on function public.order_readable(uuid) from public, anon;
revoke all on function public.vendor_order_update_ok(uuid, uuid, uuid) from public, anon;
revoke all on function public.order_owned_by_current_vendor(uuid) from public, anon;
revoke all on function public.pick_list_accessible(uuid) from public, anon;

grant execute on function public.is_active_vendor() to authenticated, service_role;
grant execute on function public.seller_can_access_customer(uuid) to authenticated, service_role;
grant execute on function public.order_readable(uuid) to authenticated, service_role;
grant execute on function public.vendor_order_update_ok(uuid, uuid, uuid) to authenticated, service_role;
grant execute on function public.order_owned_by_current_vendor(uuid) to authenticated, service_role;
grant execute on function public.pick_list_accessible(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Asignaciones
-- Fuga: customer_assignments_crm (FOR ALL + is_crm_seller) dejaba a cualquier
-- vendedor leer y reescribir la cartera de los demás.
-- ---------------------------------------------------------------------------
drop policy if exists customer_assignments_crm on public.customer_assignments;
drop policy if exists customer_assignments_select_scoped on public.customer_assignments;
drop policy if exists customer_assignments_insert_manager on public.customer_assignments;
drop policy if exists customer_assignments_update_manager on public.customer_assignments;
drop policy if exists customer_assignments_delete_manager on public.customer_assignments;

create policy customer_assignments_select_scoped
  on public.customer_assignments
  for select
  to authenticated
  using (public.is_crm_manager() or seller_user_id = auth.uid());

create policy customer_assignments_insert_manager
  on public.customer_assignments
  for insert
  to authenticated
  with check (public.is_crm_manager());

create policy customer_assignments_update_manager
  on public.customer_assignments
  for update
  to authenticated
  using (public.is_crm_manager())
  with check (public.is_crm_manager());

create policy customer_assignments_delete_manager
  on public.customer_assignments
  for delete
  to authenticated
  using (public.is_crm_manager());

-- ---------------------------------------------------------------------------
-- Ubicaciones
-- Fuga: customer_locations_crm (FOR ALL + is_crm_seller) exponía la geo de
-- toda la cartera a cualquier vendedor.
-- ---------------------------------------------------------------------------
drop policy if exists customer_locations_crm on public.customer_locations;
drop policy if exists customer_locations_select_scoped on public.customer_locations;
drop policy if exists customer_locations_insert_scoped on public.customer_locations;
drop policy if exists customer_locations_update_scoped on public.customer_locations;
drop policy if exists customer_locations_delete_manager on public.customer_locations;

create policy customer_locations_select_scoped
  on public.customer_locations
  for select
  to authenticated
  using (public.seller_can_access_customer(customer_id));

create policy customer_locations_insert_scoped
  on public.customer_locations
  for insert
  to authenticated
  with check (public.seller_can_access_customer(customer_id));

create policy customer_locations_update_scoped
  on public.customer_locations
  for update
  to authenticated
  using (public.seller_can_access_customer(customer_id))
  with check (public.seller_can_access_customer(customer_id));

create policy customer_locations_delete_manager
  on public.customer_locations
  for delete
  to authenticated
  using (public.is_crm_manager());

-- ---------------------------------------------------------------------------
-- Visitas
-- Fuga: sales_visits_crm exigía seller_user_id = auth.uid() pero no exigía
-- que el cliente estuviera en la cartera del vendedor.
-- ---------------------------------------------------------------------------
drop policy if exists sales_visits_crm on public.sales_visits;
drop policy if exists sales_visits_select_scoped on public.sales_visits;
drop policy if exists sales_visits_insert_scoped on public.sales_visits;
drop policy if exists sales_visits_update_scoped on public.sales_visits;
drop policy if exists sales_visits_delete_manager on public.sales_visits;

create policy sales_visits_select_scoped
  on public.sales_visits
  for select
  to authenticated
  using (public.is_crm_manager() or seller_user_id = auth.uid());

create policy sales_visits_insert_scoped
  on public.sales_visits
  for insert
  to authenticated
  with check (
    public.is_crm_manager()
    or (
      public.is_active_vendor()
      and seller_user_id = auth.uid()
      and public.seller_can_access_customer(customer_id)
    )
  );

create policy sales_visits_update_scoped
  on public.sales_visits
  for update
  to authenticated
  using (public.is_crm_manager() or seller_user_id = auth.uid())
  with check (
    public.is_crm_manager()
    or (
      public.is_active_vendor()
      and seller_user_id = auth.uid()
      and public.seller_can_access_customer(customer_id)
    )
  );

create policy sales_visits_delete_manager
  on public.sales_visits
  for delete
  to authenticated
  using (public.is_crm_manager());

-- ---------------------------------------------------------------------------
-- Pedidos
-- Fuga: orders_select_staff incluía is_orders_staff(), y ese rol incluye
-- vendor, así que el vendedor leía todos los pedidos.
-- orders_write_staff / order_lines_staff / order_status_history_staff
-- dejaban escribir filas de otros vendedores.
-- ---------------------------------------------------------------------------
drop policy if exists orders_select_staff on public.orders;
drop policy if exists orders_write_staff on public.orders;
drop policy if exists orders_select_scoped on public.orders;
drop policy if exists orders_insert_scoped on public.orders;
drop policy if exists orders_update_scoped on public.orders;
drop policy if exists orders_delete_manager on public.orders;

create policy orders_select_scoped
  on public.orders
  for select
  to authenticated
  using (public.is_warehouse_ops() or seller_user_id = auth.uid());

create policy orders_insert_scoped
  on public.orders
  for insert
  to authenticated
  with check (
    public.is_orders_manager()
    or (
      public.is_active_vendor()
      and seller_user_id = auth.uid()
      and public.seller_can_access_customer(customer_id)
    )
  );

create policy orders_update_scoped
  on public.orders
  for update
  to authenticated
  using (
    public.is_warehouse_ops()
    or (public.is_active_vendor() and seller_user_id = auth.uid())
  )
  with check (
    public.is_warehouse_ops()
    or public.vendor_order_update_ok(id, seller_user_id, customer_id)
  );

create policy orders_delete_manager
  on public.orders
  for delete
  to authenticated
  using (public.is_orders_manager());

drop policy if exists order_lines_staff on public.order_lines;
drop policy if exists order_lines_select_scoped on public.order_lines;
drop policy if exists order_lines_insert_scoped on public.order_lines;
drop policy if exists order_lines_update_scoped on public.order_lines;
drop policy if exists order_lines_delete_manager on public.order_lines;

create policy order_lines_select_scoped
  on public.order_lines
  for select
  to authenticated
  using (public.order_readable(order_id));

create policy order_lines_insert_scoped
  on public.order_lines
  for insert
  to authenticated
  with check (
    public.is_warehouse_ops()
    or public.order_owned_by_current_vendor(order_id)
  );

create policy order_lines_update_scoped
  on public.order_lines
  for update
  to authenticated
  using (
    public.is_warehouse_ops()
    or public.order_owned_by_current_vendor(order_id)
  )
  with check (
    public.is_warehouse_ops()
    or public.order_owned_by_current_vendor(order_id)
  );

create policy order_lines_delete_manager
  on public.order_lines
  for delete
  to authenticated
  using (public.is_orders_manager());

drop policy if exists order_status_history_staff on public.order_status_history;
drop policy if exists order_status_history_select_scoped on public.order_status_history;
drop policy if exists order_status_history_insert_scoped on public.order_status_history;
drop policy if exists order_status_history_update_manager on public.order_status_history;
drop policy if exists order_status_history_delete_manager on public.order_status_history;

create policy order_status_history_select_scoped
  on public.order_status_history
  for select
  to authenticated
  using (public.order_readable(order_id));

create policy order_status_history_insert_scoped
  on public.order_status_history
  for insert
  to authenticated
  with check (
    public.is_warehouse_ops()
    or public.order_owned_by_current_vendor(order_id)
  );

create policy order_status_history_update_manager
  on public.order_status_history
  for update
  to authenticated
  using (public.is_orders_manager())
  with check (public.is_orders_manager());

create policy order_status_history_delete_manager
  on public.order_status_history
  for delete
  to authenticated
  using (public.is_orders_manager());

-- ---------------------------------------------------------------------------
-- Libros de la hoja CLIENTES
-- Fuga: customer_workbooks_crm (FOR ALL + is_crm_seller) dejaba al vendedor
-- cambiar columnas compartidas. La lectura se mantiene.
-- ---------------------------------------------------------------------------
drop policy if exists customer_workbooks_crm on public.customer_workbooks;
drop policy if exists customer_workbooks_select_seller on public.customer_workbooks;
drop policy if exists customer_workbooks_insert_manager on public.customer_workbooks;
drop policy if exists customer_workbooks_update_manager on public.customer_workbooks;
drop policy if exists customer_workbooks_delete_manager on public.customer_workbooks;

create policy customer_workbooks_select_seller
  on public.customer_workbooks
  for select
  to authenticated
  using (public.is_crm_seller());

create policy customer_workbooks_insert_manager
  on public.customer_workbooks
  for insert
  to authenticated
  with check (public.is_crm_manager());

create policy customer_workbooks_update_manager
  on public.customer_workbooks
  for update
  to authenticated
  using (public.is_crm_manager())
  with check (public.is_crm_manager());

create policy customer_workbooks_delete_manager
  on public.customer_workbooks
  for delete
  to authenticated
  using (public.is_crm_manager());

-- ---------------------------------------------------------------------------
-- Picking
-- Fuga: pick_lists_ops / pick_list_lines_ops aceptaban is_orders_staff(),
-- así que un vendedor operaba listas de pedidos ajenos.
-- El almacén (is_warehouse_ops) conserva el acceso operativo.
-- ---------------------------------------------------------------------------
drop policy if exists pick_lists_ops on public.pick_lists;
drop policy if exists pick_lists_select_scoped on public.pick_lists;
drop policy if exists pick_lists_insert_scoped on public.pick_lists;
drop policy if exists pick_lists_update_scoped on public.pick_lists;
drop policy if exists pick_lists_delete_warehouse on public.pick_lists;

create policy pick_lists_select_scoped
  on public.pick_lists
  for select
  to authenticated
  using (
    public.is_warehouse_ops()
    or public.order_owned_by_current_vendor(order_id)
  );

create policy pick_lists_insert_scoped
  on public.pick_lists
  for insert
  to authenticated
  with check (
    public.is_warehouse_ops()
    or public.order_owned_by_current_vendor(order_id)
  );

create policy pick_lists_update_scoped
  on public.pick_lists
  for update
  to authenticated
  using (
    public.is_warehouse_ops()
    or public.order_owned_by_current_vendor(order_id)
  )
  with check (
    public.is_warehouse_ops()
    or public.order_owned_by_current_vendor(order_id)
  );

create policy pick_lists_delete_warehouse
  on public.pick_lists
  for delete
  to authenticated
  using (public.is_warehouse_ops());

drop policy if exists pick_list_lines_ops on public.pick_list_lines;
drop policy if exists pick_list_lines_select_scoped on public.pick_list_lines;
drop policy if exists pick_list_lines_insert_scoped on public.pick_list_lines;
drop policy if exists pick_list_lines_update_scoped on public.pick_list_lines;
drop policy if exists pick_list_lines_delete_warehouse on public.pick_list_lines;

create policy pick_list_lines_select_scoped
  on public.pick_list_lines
  for select
  to authenticated
  using (public.pick_list_accessible(pick_list_id));

create policy pick_list_lines_insert_scoped
  on public.pick_list_lines
  for insert
  to authenticated
  with check (public.pick_list_accessible(pick_list_id));

create policy pick_list_lines_update_scoped
  on public.pick_list_lines
  for update
  to authenticated
  using (public.pick_list_accessible(pick_list_id))
  with check (public.pick_list_accessible(pick_list_id));

create policy pick_list_lines_delete_warehouse
  on public.pick_list_lines
  for delete
  to authenticated
  using (public.is_warehouse_ops());

comment on function public.seller_can_access_customer(uuid) is
  'Fase 0 móvil: manager, asignación o default_seller_id. No recursa RLS.';
comment on function public.vendor_order_update_ok(uuid, uuid, uuid) is
  'Fase 0 móvil: el vendedor no puede ceder su pedido ni saltar de cartera.';
