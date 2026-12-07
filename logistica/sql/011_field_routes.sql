-- Apolo Logística de campo — rutas comerciales (no son rutas de entrega).
-- Ejecutar en Supabase SQL Editor (idempotente).
-- delivery_routes sigue siendo solo despacho / pedidos.

create extension if not exists "pgcrypto";

create table if not exists public.field_routes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  route_date date not null default (current_date),
  seller_user_id uuid not null references public.users(id) on delete restrict,
  status text not null default 'planificada'
    check (status in ('planificada', 'en_curso', 'cerrada', 'cancelada')),
  notes text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists field_routes_date_idx
  on public.field_routes (route_date desc, code);

create index if not exists field_routes_seller_idx
  on public.field_routes (seller_user_id, route_date desc);

create table if not exists public.field_route_stops (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.field_routes(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  sequence integer not null check (sequence > 0),
  status text not null default 'pendiente'
    check (status in ('pendiente', 'visitado', 'omitido', 'fallido')),
  notes text,
  created_at timestamptz not null default now(),
  unique (route_id, sequence),
  unique (route_id, customer_id)
);

create index if not exists field_route_stops_route_idx
  on public.field_route_stops (route_id, sequence);

alter table public.field_routes enable row level security;
alter table public.field_route_stops enable row level security;

drop policy if exists field_routes_select on public.field_routes;
create policy field_routes_select
  on public.field_routes for select to authenticated
  using (
    public.is_crm_manager()
    or seller_user_id = auth.uid()
  );

drop policy if exists field_routes_write on public.field_routes;
create policy field_routes_write
  on public.field_routes for all to authenticated
  using (public.is_crm_manager())
  with check (public.is_crm_manager());

drop policy if exists field_route_stops_select on public.field_route_stops;
create policy field_route_stops_select
  on public.field_route_stops for select to authenticated
  using (
    exists (
      select 1
      from public.field_routes r
      where r.id = route_id
        and (
          public.is_crm_manager()
          or r.seller_user_id = auth.uid()
        )
    )
  );

drop policy if exists field_route_stops_write on public.field_route_stops;
create policy field_route_stops_write
  on public.field_route_stops for all to authenticated
  using (
    exists (
      select 1
      from public.field_routes r
      where r.id = route_id
        and (
          public.is_crm_manager()
          or r.seller_user_id = auth.uid()
        )
    )
  )
  with check (
    exists (
      select 1
      from public.field_routes r
      where r.id = route_id
        and (
          public.is_crm_manager()
          or r.seller_user_id = auth.uid()
        )
    )
  );

comment on table public.field_routes is 'Rutas comerciales de visita. No usar para entrega.';
comment on table public.field_route_stops is 'Paradas ordenadas de una ruta comercial.';
