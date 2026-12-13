-- Jornada del repartidor: recojo en agencia, vehículo y cobro Yape.
-- Prerrequisito: 005_routes_delivery.sql, 021_delivery_pod.sql, 021b_delivery_evidences_storage.sql
-- Idempotente. Ejecutar en el SQL Editor de Supabase.

-- ---------------------------------------------------------------------------
-- delivery_routes: recojo y transporte
-- ---------------------------------------------------------------------------
alter table public.delivery_routes
  add column if not exists pickup_confirmed_at timestamptz;

alter table public.delivery_routes
  add column if not exists pickup_notes text;

alter table public.delivery_routes
  add column if not exists vehicle_plate text;

alter table public.delivery_routes
  add column if not exists vehicle_photo_path text;

alter table public.delivery_routes
  add column if not exists vehicle_reported_at timestamptz;

comment on column public.delivery_routes.pickup_confirmed_at is 'Cuándo el repartidor confirmó el recojo en agencia';
comment on column public.delivery_routes.pickup_notes is 'Nota general del recojo (faltantes u observaciones)';
comment on column public.delivery_routes.vehicle_plate is 'Placa del transporte usado en la jornada';
comment on column public.delivery_routes.vehicle_photo_path is 'Path en delivery-evidences: route/{route_id}/vehiculo.ext';
comment on column public.delivery_routes.vehicle_reported_at is 'Cuándo se registró placa y foto del vehículo';

-- ---------------------------------------------------------------------------
-- Líneas verificadas en el recojo (una por producto de la ruta)
-- ---------------------------------------------------------------------------
create table if not exists public.delivery_pickup_lines (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.delivery_routes(id) on delete cascade,
  product_name text not null,
  presentation_label text,
  expected_qty integer not null check (expected_qty >= 0),
  received_qty integer not null check (received_qty >= 0),
  note text,
  created_at timestamptz not null default now(),
  constraint delivery_pickup_lines_name_nonempty check (length(btrim(product_name)) > 0)
);

create unique index if not exists delivery_pickup_lines_product_uniq
  on public.delivery_pickup_lines (route_id, product_name, coalesce(presentation_label, ''));

create index if not exists delivery_pickup_lines_route_idx
  on public.delivery_pickup_lines (route_id);

alter table public.delivery_pickup_lines enable row level security;

revoke all on table public.delivery_pickup_lines from public, anon;
grant select, insert, update, delete on table public.delivery_pickup_lines to authenticated;
grant all on table public.delivery_pickup_lines to service_role;

create or replace function public.delivery_route_accessible(target_route_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.delivery_routes r
    where r.id = target_route_id
      and (
        public.is_delivery_manager()
        or r.driver_user_id = auth.uid()
      )
  );
$$;

revoke all on function public.delivery_route_accessible(uuid) from public, anon;
grant execute on function public.delivery_route_accessible(uuid) to authenticated, service_role;

drop policy if exists delivery_pickup_lines_select on public.delivery_pickup_lines;
create policy delivery_pickup_lines_select
  on public.delivery_pickup_lines for select to authenticated
  using (public.delivery_route_accessible(route_id));

drop policy if exists delivery_pickup_lines_insert on public.delivery_pickup_lines;
create policy delivery_pickup_lines_insert
  on public.delivery_pickup_lines for insert to authenticated
  with check (public.delivery_route_accessible(route_id));

drop policy if exists delivery_pickup_lines_update on public.delivery_pickup_lines;
create policy delivery_pickup_lines_update
  on public.delivery_pickup_lines for update to authenticated
  using (public.delivery_route_accessible(route_id))
  with check (public.delivery_route_accessible(route_id));

drop policy if exists delivery_pickup_lines_delete on public.delivery_pickup_lines;
create policy delivery_pickup_lines_delete
  on public.delivery_pickup_lines for delete to authenticated
  using (public.delivery_route_accessible(route_id));

comment on table public.delivery_pickup_lines is 'Verificación de productos recogidos en agencia, por ruta.';

-- ---------------------------------------------------------------------------
-- Cobro: Yape, sin quitar IAP
-- ---------------------------------------------------------------------------
alter table public.route_stops drop constraint if exists route_stops_collection_method_check;

alter table public.route_stops
  add constraint route_stops_collection_method_check
  check (
    collection_method is null
    or collection_method in ('efectivo', 'transferencia', 'yape', 'iap', 'ninguno')
  );

comment on column public.route_stops.collection_method is 'efectivo | transferencia | yape | iap | ninguno';

-- ---------------------------------------------------------------------------
-- Foto del vehículo: path route/{route_id}/vehiculo.ext
-- Las políticas de parada (carpeta = stop uuid) se mantienen.
-- ---------------------------------------------------------------------------
drop policy if exists delivery_evidences_storage_select_route on storage.objects;
create policy delivery_evidences_storage_select_route
  on storage.objects for select to authenticated
  using (
    bucket_id = 'delivery-evidences'
    and (storage.foldername(name))[1] = 'route'
    and (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    and public.delivery_route_accessible(((storage.foldername(name))[2])::uuid)
  );

drop policy if exists delivery_evidences_storage_insert_route on storage.objects;
create policy delivery_evidences_storage_insert_route
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'delivery-evidences'
    and (storage.foldername(name))[1] = 'route'
    and (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    and public.delivery_route_accessible(((storage.foldername(name))[2])::uuid)
  );

drop policy if exists delivery_evidences_storage_update_route on storage.objects;
create policy delivery_evidences_storage_update_route
  on storage.objects for update to authenticated
  using (
    bucket_id = 'delivery-evidences'
    and (storage.foldername(name))[1] = 'route'
    and (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    and public.delivery_route_accessible(((storage.foldername(name))[2])::uuid)
  )
  with check (
    bucket_id = 'delivery-evidences'
    and (storage.foldername(name))[1] = 'route'
    and (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    and public.delivery_route_accessible(((storage.foldername(name))[2])::uuid)
  );

drop policy if exists delivery_evidences_storage_delete_route on storage.objects;
create policy delivery_evidences_storage_delete_route
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'delivery-evidences'
    and (storage.foldername(name))[1] = 'route'
    and (storage.foldername(name))[2] ~* '^[0-9a-f-]{36}$'
    and public.delivery_route_accessible(((storage.foldername(name))[2])::uuid)
  );
