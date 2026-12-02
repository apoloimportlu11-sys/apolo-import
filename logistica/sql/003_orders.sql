-- Apolo Logística — Fase 3: Pedidos operativos
-- Ejecutar en Supabase SQL Editor (idempotente).

create extension if not exists "pgcrypto";

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  customer_id uuid references public.customers(id) on delete set null,
  quote_id uuid references public.quotes(id) on delete set null,
  seller_user_id uuid references public.users(id) on delete set null,
  warehouse_id uuid references public.warehouses(id) on delete set null,
  status text not null default 'borrador'
    check (status in (
      'borrador',
      'confirmado',
      'en_preparacion',
      'listo_despacho',
      'en_ruta',
      'entregado',
      'parcial',
      'fallido',
      'cancelado'
    )),
  client_name text,
  phone text,
  city text,
  notes text,
  total_units integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_status_idx on public.orders (status, created_at desc);
create index if not exists orders_seller_idx on public.orders (seller_user_id, created_at desc);
create index if not exists orders_customer_idx on public.orders (customer_id);
create index if not exists orders_quote_idx on public.orders (quote_id);

create table if not exists public.order_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id text,
  presentation_id text,
  product_name text not null,
  brand text,
  presentation_label text,
  quantity integer not null check (quantity > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists order_lines_order_idx on public.order_lines (order_id);

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  changed_by uuid references public.users(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists order_status_history_order_idx
  on public.order_status_history (order_id, created_at desc);

alter table public.quotes
  add column if not exists converted_order_id uuid references public.orders(id) on delete set null;

alter table public.orders enable row level security;
alter table public.order_lines enable row level security;
alter table public.order_status_history enable row level security;

create or replace function public.is_orders_staff()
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
      and u.role in ('admin', 'supervisor', 'vendor', 'almacen')
  );
$$;

create or replace function public.is_orders_manager()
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

drop policy if exists orders_select_staff on public.orders;
create policy orders_select_staff
  on public.orders for select to authenticated
  using (
    public.is_orders_manager()
    or seller_user_id = auth.uid()
    or public.is_orders_staff()
  );

drop policy if exists orders_write_staff on public.orders;
create policy orders_write_staff
  on public.orders for all to authenticated
  using (public.is_orders_staff())
  with check (public.is_orders_staff());

drop policy if exists order_lines_staff on public.order_lines;
create policy order_lines_staff
  on public.order_lines for all to authenticated
  using (public.is_orders_staff())
  with check (public.is_orders_staff());

drop policy if exists order_status_history_staff on public.order_status_history;
create policy order_status_history_staff
  on public.order_status_history for all to authenticated
  using (public.is_orders_staff())
  with check (public.is_orders_staff());

comment on table public.orders is 'Apolo Logística Fase 3: pedidos operativos.';
comment on table public.order_lines is 'Apolo Logística Fase 3: líneas de pedido.';
comment on table public.order_status_history is 'Apolo Logística Fase 3: auditoría de estados.';
