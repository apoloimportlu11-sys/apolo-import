-- Fase H+ — POD de reparto: cobro, destinatario, rebotes, evidencias
-- Prerrequisito: 005_routes_delivery.sql
-- Idempotente. Pausar npm run dev si hay deadlock en Storage.

-- ---------------------------------------------------------------------------
-- route_stops: campos de cierre / cobranza
-- ---------------------------------------------------------------------------
alter table public.route_stops
  add column if not exists received_by_name text;

alter table public.route_stops
  add column if not exists received_by_doc text;

alter table public.route_stops
  add column if not exists received_by_relation text;

alter table public.route_stops
  add column if not exists collection_method text;

alter table public.route_stops
  add column if not exists collection_amount numeric(12, 2);

alter table public.route_stops
  add column if not exists bounce_reason text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'route_stops_collection_method_check'
  ) then
    alter table public.route_stops
      add constraint route_stops_collection_method_check
      check (
        collection_method is null
        or collection_method in ('efectivo', 'transferencia', 'iap', 'ninguno')
      );
  end if;
end $$;

comment on column public.route_stops.received_by_name is 'Nombre de quien recibió la entrega';
comment on column public.route_stops.received_by_doc is 'DNI/doc opcional del receptor';
comment on column public.route_stops.received_by_relation is 'dueño | encargado | otro';
comment on column public.route_stops.collection_method is 'efectivo | transferencia | iap | ninguno';
comment on column public.route_stops.collection_amount is 'Monto cobrado (opcional)';
comment on column public.route_stops.bounce_reason is 'Motivo de rebote cuando status=fallido';

-- ---------------------------------------------------------------------------
-- Helper: acceso a parada de ruta (manager o driver asignado)
-- ---------------------------------------------------------------------------
create or replace function public.route_stop_accessible(target_stop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.route_stops s
    join public.delivery_routes r on r.id = s.route_id
    where s.id = target_stop_id
      and (
        public.is_delivery_manager()
        or r.driver_user_id = auth.uid()
      )
  );
$$;

revoke all on function public.route_stop_accessible(uuid) from public, anon;
grant execute on function public.route_stop_accessible(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- route_stop_evidences
-- ---------------------------------------------------------------------------
create table if not exists public.route_stop_evidences (
  id uuid primary key default gen_random_uuid(),
  stop_id uuid not null references public.route_stops(id) on delete cascade,
  storage_path text not null,
  content_type text not null default 'image/jpeg',
  uploaded_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint route_stop_evidences_path_nonempty check (length(btrim(storage_path)) > 0)
);

create index if not exists route_stop_evidences_stop_idx
  on public.route_stop_evidences (stop_id, created_at desc);

create unique index if not exists route_stop_evidences_path_uniq
  on public.route_stop_evidences (storage_path);

alter table public.route_stop_evidences enable row level security;

revoke all on table public.route_stop_evidences from public, anon;
grant select, insert, delete on table public.route_stop_evidences to authenticated;
grant all on table public.route_stop_evidences to service_role;

drop policy if exists route_stop_evidences_select on public.route_stop_evidences;
create policy route_stop_evidences_select
  on public.route_stop_evidences for select to authenticated
  using (public.route_stop_accessible(stop_id));

drop policy if exists route_stop_evidences_insert on public.route_stop_evidences;
create policy route_stop_evidences_insert
  on public.route_stop_evidences for insert to authenticated
  with check (
    public.route_stop_accessible(stop_id)
    and uploaded_by = auth.uid()
  );

drop policy if exists route_stop_evidences_delete on public.route_stop_evidences;
create policy route_stop_evidences_delete
  on public.route_stop_evidences for delete to authenticated
  using (
    public.is_delivery_manager()
    or uploaded_by = auth.uid()
  );

comment on table public.route_stop_evidences is 'Fotos POD de entrega. Path en bucket delivery-evidences.';

-- ---------------------------------------------------------------------------
-- Lectura/actualización de pedidos en la ruta del repartidor
-- ---------------------------------------------------------------------------
create or replace function public.order_on_my_delivery_route(target_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.route_stops s
    join public.delivery_routes r on r.id = s.route_id
    where s.order_id = target_order_id
      and r.driver_user_id = auth.uid()
      and coalesce(r.status, '') <> 'cancelada'
  );
$$;

revoke all on function public.order_on_my_delivery_route(uuid) from public, anon;
grant execute on function public.order_on_my_delivery_route(uuid) to authenticated, service_role;

-- Ampliar order_readable (015 / 006) para líneas de pedido en ruta del driver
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
        or public.seller_can_access_customer(o.customer_id)
        or public.order_on_my_delivery_route(o.id)
      )
  );
$$;

drop policy if exists orders_select_driver_route on public.orders;
create policy orders_select_driver_route
  on public.orders
  for select
  to authenticated
  using (public.order_on_my_delivery_route(id));

drop policy if exists orders_update_driver_route on public.orders;
create policy orders_update_driver_route
  on public.orders
  for update
  to authenticated
  using (public.order_on_my_delivery_route(id))
  with check (public.order_on_my_delivery_route(id));

-- Ubicación del local de pedidos en la ruta del repartidor (mapa)
drop policy if exists customer_locations_select_driver_route on public.customer_locations;
create policy customer_locations_select_driver_route
  on public.customer_locations
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.orders o
      where o.customer_id = customer_locations.customer_id
        and public.order_on_my_delivery_route(o.id)
    )
  );
