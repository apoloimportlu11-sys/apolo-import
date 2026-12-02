-- Apolo Logística — Fase 1: cimientos
-- Ejecutar en Supabase SQL Editor (idempotente).
-- No modifica products.stock; crea stock por almacén en paralelo (dual-read).

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Almacenes
-- ---------------------------------------------------------------------------
create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  address text,
  city text,
  is_active boolean not null default true,
  is_default boolean not null default false,
  sort_order integer not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists warehouses_one_default_idx
  on public.warehouses ((is_default))
  where is_default = true;

create index if not exists warehouses_active_idx
  on public.warehouses (is_active, sort_order);

-- ---------------------------------------------------------------------------
-- Stock por almacén (producto y/o presentación)
-- ---------------------------------------------------------------------------
-- product_id / presentation_id sin FK tipada: products.id puede ser text o uuid
-- según el entorno; la integridad la refuerza la app + índices únicos.
create table if not exists public.warehouse_stock (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  product_id text not null,
  presentation_id text,
  qty integer not null default 0 check (qty >= 0),
  qty_reserved integer not null default 0 check (qty_reserved >= 0),
  updated_at timestamptz not null default now(),
  constraint warehouse_stock_qty_available check (qty_reserved <= qty)
);

create unique index if not exists warehouse_stock_product_uniq
  on public.warehouse_stock (warehouse_id, product_id)
  where presentation_id is null;

create unique index if not exists warehouse_stock_presentation_uniq
  on public.warehouse_stock (warehouse_id, presentation_id)
  where presentation_id is not null;

create index if not exists warehouse_stock_product_idx
  on public.warehouse_stock (product_id);

create index if not exists warehouse_stock_warehouse_idx
  on public.warehouse_stock (warehouse_id);

-- ---------------------------------------------------------------------------
-- Extender movimientos de inventario (compatible con legacy)
-- ---------------------------------------------------------------------------
alter table public.inventory_movements
  add column if not exists warehouse_id uuid references public.warehouses(id) on delete set null;

alter table public.inventory_movements
  add column if not exists ref_type text;

alter table public.inventory_movements
  add column if not exists ref_id text;

create index if not exists inventory_movements_warehouse_idx
  on public.inventory_movements (warehouse_id);

-- ---------------------------------------------------------------------------
-- Auditoría genérica
-- ---------------------------------------------------------------------------
create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  actor_email text,
  action text not null,
  entity_type text not null,
  entity_id text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_events_entity_idx
  on public.audit_events (entity_type, entity_id, created_at desc);

create index if not exists audit_events_created_idx
  on public.audit_events (created_at desc);

-- ---------------------------------------------------------------------------
-- Seed: 2 almacenes
-- ---------------------------------------------------------------------------
insert into public.warehouses (code, name, address, city, is_active, is_default, sort_order, notes)
values
  ('WH-01', 'Almacén Principal', null, null, true, true, 1, 'Bodega principal Apolo'),
  ('WH-02', 'Almacén Secundario', null, null, true, false, 2, 'Bodega secundaria / apoyo')
on conflict (code) do update
set
  name = excluded.name,
  is_active = true,
  updated_at = now();

-- ---------------------------------------------------------------------------
-- Backfill stock del almacén default desde products / presentaciones
-- (no toca products.stock; solo inicializa warehouse_stock si está vacío)
-- ---------------------------------------------------------------------------
with default_wh as (
  select id from public.warehouses where is_default = true limit 1
)
insert into public.warehouse_stock (warehouse_id, product_id, presentation_id, qty, qty_reserved, updated_at)
select
  d.id,
  p.id::text,
  null,
  greatest(0, coalesce(p.stock, 0)::integer),
  0,
  now()
from public.products p
cross join default_wh d
where not exists (
  select 1 from public.warehouse_stock ws
  where ws.warehouse_id = d.id and ws.product_id = p.id::text and ws.presentation_id is null
);

with default_wh as (
  select id from public.warehouses where is_default = true limit 1
)
insert into public.warehouse_stock (warehouse_id, product_id, presentation_id, qty, qty_reserved, updated_at)
select
  d.id,
  pp.product_id::text,
  pp.id::text,
  greatest(0, coalesce(pp.stock, 0)::integer),
  0,
  now()
from public.product_presentations pp
cross join default_wh d
where not exists (
  select 1 from public.warehouse_stock ws
  where ws.warehouse_id = d.id and ws.presentation_id = pp.id::text
);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.warehouses enable row level security;
alter table public.warehouse_stock enable row level security;
alter table public.audit_events enable row level security;

create or replace function public.is_logistics_staff()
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
      and u.role in ('admin', 'supervisor', 'vendor', 'almacen', 'repartidor', 'editor')
  );
$$;

create or replace function public.can_manage_warehouses()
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
      and u.role in ('admin', 'supervisor', 'almacen')
  );
$$;

drop policy if exists warehouses_select_staff on public.warehouses;
create policy warehouses_select_staff
  on public.warehouses for select to authenticated
  using (public.is_logistics_staff());

drop policy if exists warehouses_write_managers on public.warehouses;
create policy warehouses_write_managers
  on public.warehouses for all to authenticated
  using (public.can_manage_warehouses())
  with check (public.can_manage_warehouses());

drop policy if exists warehouse_stock_select_staff on public.warehouse_stock;
create policy warehouse_stock_select_staff
  on public.warehouse_stock for select to authenticated
  using (public.is_logistics_staff());

drop policy if exists warehouse_stock_write_managers on public.warehouse_stock;
create policy warehouse_stock_write_managers
  on public.warehouse_stock for all to authenticated
  using (public.can_manage_warehouses())
  with check (public.can_manage_warehouses());

drop policy if exists audit_events_select_managers on public.audit_events;
create policy audit_events_select_managers
  on public.audit_events for select to authenticated
  using (
    exists (
      select 1 from public.users u
      where u.id = auth.uid()
        and coalesce(u.is_active, true) = true
        and u.role in ('admin', 'supervisor')
    )
  );

drop policy if exists audit_events_insert_staff on public.audit_events;
create policy audit_events_insert_staff
  on public.audit_events for insert to authenticated
  with check (public.is_logistics_staff());

comment on table public.warehouses is 'Apolo Logística: almacenes físicos (Fase 1).';
comment on table public.warehouse_stock is 'Apolo Logística: stock por almacén; products.stock sigue como agregado legacy hasta Fase 4.';
comment on table public.audit_events is 'Apolo Logística: bitácora de operaciones.';
