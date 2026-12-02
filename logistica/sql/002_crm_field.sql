-- Apolo Logística — Fase 2: CRM de campo
-- Ejecutar en Supabase SQL Editor (idempotente).
-- Extiende customers y crea ubicaciones, asignaciones y visitas.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Extensión de customers (sin romper cotizaciones)
-- ---------------------------------------------------------------------------
alter table public.customers
  add column if not exists document_id text;

alter table public.customers
  add column if not exists address text;

alter table public.customers
  add column if not exists is_active boolean;

update public.customers
set is_active = true
where is_active is null;

alter table public.customers
  alter column is_active set default true;

alter table public.customers
  add column if not exists default_seller_id uuid references public.users(id) on delete set null;

create index if not exists customers_default_seller_idx
  on public.customers (default_seller_id);

create index if not exists customers_active_idx
  on public.customers (is_active);

create index if not exists customers_name_idx
  on public.customers (name);

-- ---------------------------------------------------------------------------
-- Ubicaciones geolocalizadas del cliente
-- ---------------------------------------------------------------------------
create table if not exists public.customer_locations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  label text not null default 'Principal',
  address text,
  city text,
  reference_note text,
  lat double precision,
  lng double precision,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customer_locations_customer_idx
  on public.customer_locations (customer_id);

create unique index if not exists customer_locations_one_primary_idx
  on public.customer_locations (customer_id)
  where is_primary = true;

-- ---------------------------------------------------------------------------
-- Asignación vendedor ↔ cliente
-- ---------------------------------------------------------------------------
create table if not exists public.customer_assignments (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  seller_user_id uuid not null references public.users(id) on delete cascade,
  is_primary boolean not null default true,
  assigned_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (customer_id, seller_user_id)
);

create index if not exists customer_assignments_seller_idx
  on public.customer_assignments (seller_user_id);

-- ---------------------------------------------------------------------------
-- Visitas comerciales
-- ---------------------------------------------------------------------------
create table if not exists public.sales_visits (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  seller_user_id uuid not null references public.users(id) on delete restrict,
  location_id uuid references public.customer_locations(id) on delete set null,
  visited_at timestamptz not null default now(),
  checkin_lat double precision,
  checkin_lng double precision,
  outcome text not null default 'realizada'
    check (outcome in ('programada', 'realizada', 'no_encontrado', 'interes', 'pedido', 'cancelada')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sales_visits_customer_idx
  on public.sales_visits (customer_id, visited_at desc);

create index if not exists sales_visits_seller_idx
  on public.sales_visits (seller_user_id, visited_at desc);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.customer_locations enable row level security;
alter table public.customer_assignments enable row level security;
alter table public.sales_visits enable row level security;

create or replace function public.is_crm_manager()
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
      and u.role in ('admin', 'supervisor')
  );
$$;

create or replace function public.is_crm_seller()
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
      and u.role in ('admin', 'supervisor', 'vendor')
  );
$$;

-- No alteramos RLS de public.customers: cotizaciones web ya la usan (service role).
-- El filtrado de cartera vendedor se aplica en la app (Fase 2).

drop policy if exists customer_locations_crm on public.customer_locations;
create policy customer_locations_crm
  on public.customer_locations for all to authenticated
  using (public.is_crm_seller())
  with check (public.is_crm_seller());

drop policy if exists customer_assignments_crm on public.customer_assignments;
create policy customer_assignments_crm
  on public.customer_assignments for all to authenticated
  using (public.is_crm_seller())
  with check (public.is_crm_seller());

drop policy if exists sales_visits_crm on public.sales_visits;
create policy sales_visits_crm
  on public.sales_visits for all to authenticated
  using (
    public.is_crm_manager()
    or seller_user_id = auth.uid()
  )
  with check (
    public.is_crm_manager()
    or seller_user_id = auth.uid()
  );

comment on table public.customer_locations is 'Apolo Logística Fase 2: geo de clientes.';
comment on table public.customer_assignments is 'Apolo Logística Fase 2: cartera vendedor.';
comment on table public.sales_visits is 'Apolo Logística Fase 2: visitas comerciales.';
