-- Apolo Logística — Fase 5: Rutas y entregas
-- Ejecutar en Supabase SQL Editor (idempotente).

create extension if not exists "pgcrypto";

create table if not exists public.delivery_routes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  route_date date not null default (timezone('utc', now()))::date,
  driver_user_id uuid references public.users(id) on delete set null,
  warehouse_id uuid references public.warehouses(id) on delete set null,
  status text not null default 'planificada'
    check (status in ('planificada', 'en_curso', 'cerrada', 'cancelada')),
  notes text,
  started_at timestamptz,
  closed_at timestamptz,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists delivery_routes_date_idx
  on public.delivery_routes (route_date desc, status);

create index if not exists delivery_routes_driver_idx
  on public.delivery_routes (driver_user_id, route_date desc);

create table if not exists public.route_stops (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.delivery_routes(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete restrict,
  sequence integer not null default 1,
  status text not null default 'pendiente'
    check (status in ('pendiente', 'en_camino', 'entregado', 'parcial', 'fallido')),
  client_name text,
  address text,
  city text,
  phone text,
  checkin_lat double precision,
  checkin_lng double precision,
  pod_notes text,
  failed_reason text,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (route_id, order_id)
);

create index if not exists route_stops_route_idx
  on public.route_stops (route_id, sequence);

create index if not exists route_stops_order_idx
  on public.route_stops (order_id);

alter table public.orders
  add column if not exists delivery_route_id uuid references public.delivery_routes(id) on delete set null;

alter table public.delivery_routes enable row level security;
alter table public.route_stops enable row level security;

create or replace function public.is_delivery_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users u
    where u.id = auth.uid()
      and coalesce(u.is_active, true) = true
      and u.role in ('admin', 'supervisor', 'almacen')
  );
$$;

create or replace function public.is_delivery_driver()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users u
    where u.id = auth.uid()
      and coalesce(u.is_active, true) = true
      and u.role in ('admin', 'supervisor', 'repartidor', 'almacen')
  );
$$;

drop policy if exists delivery_routes_access on public.delivery_routes;
create policy delivery_routes_access
  on public.delivery_routes for all to authenticated
  using (
    public.is_delivery_manager()
    or driver_user_id = auth.uid()
  )
  with check (
    public.is_delivery_manager()
    or driver_user_id = auth.uid()
  );

drop policy if exists route_stops_access on public.route_stops;
create policy route_stops_access
  on public.route_stops for all to authenticated
  using (
    public.is_delivery_manager()
    or exists (
      select 1 from public.delivery_routes r
      where r.id = route_stops.route_id
        and r.driver_user_id = auth.uid()
    )
  )
  with check (
    public.is_delivery_manager()
    or exists (
      select 1 from public.delivery_routes r
      where r.id = route_stops.route_id
        and r.driver_user_id = auth.uid()
    )
  );

comment on table public.delivery_routes is 'Apolo Logística Fase 5: rutas de repartidores.';
comment on table public.route_stops is 'Apolo Logística Fase 5: paradas / entregas con POD.';
