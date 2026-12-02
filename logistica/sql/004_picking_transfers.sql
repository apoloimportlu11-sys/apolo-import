-- Apolo Logística — Fase 4: Picking y transferencias
-- Ejecutar en Supabase SQL Editor (idempotente).

create extension if not exists "pgcrypto";

create table if not exists public.pick_lists (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  order_id uuid not null references public.orders(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  status text not null default 'abierta'
    check (status in ('abierta', 'en_proceso', 'completada', 'cancelada')),
  assigned_to uuid references public.users(id) on delete set null,
  notes text,
  completed_at timestamptz,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pick_lists_order_idx on public.pick_lists (order_id);
create index if not exists pick_lists_status_idx on public.pick_lists (status, created_at desc);
create index if not exists pick_lists_warehouse_idx on public.pick_lists (warehouse_id);

create table if not exists public.pick_list_lines (
  id uuid primary key default gen_random_uuid(),
  pick_list_id uuid not null references public.pick_lists(id) on delete cascade,
  order_line_id uuid references public.order_lines(id) on delete set null,
  product_id text,
  presentation_id text,
  product_name text not null,
  brand text,
  presentation_label text,
  qty_requested integer not null check (qty_requested > 0),
  qty_picked integer not null default 0 check (qty_picked >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint pick_list_lines_qty_check check (qty_picked <= qty_requested)
);

create index if not exists pick_list_lines_pick_idx on public.pick_list_lines (pick_list_id);

create table if not exists public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  from_warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  to_warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  status text not null default 'borrador'
    check (status in ('borrador', 'confirmada', 'cancelada')),
  notes text,
  created_by uuid references public.users(id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stock_transfers_different_wh check (from_warehouse_id <> to_warehouse_id)
);

create index if not exists stock_transfers_status_idx
  on public.stock_transfers (status, created_at desc);

create table if not exists public.stock_transfer_lines (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.stock_transfers(id) on delete cascade,
  product_id text not null,
  presentation_id text,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists stock_transfer_lines_transfer_idx
  on public.stock_transfer_lines (transfer_id);

alter table public.orders
  add column if not exists pick_list_id uuid references public.pick_lists(id) on delete set null;

alter table public.pick_lists enable row level security;
alter table public.pick_list_lines enable row level security;
alter table public.stock_transfers enable row level security;
alter table public.stock_transfer_lines enable row level security;

create or replace function public.is_warehouse_ops()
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

drop policy if exists pick_lists_ops on public.pick_lists;
create policy pick_lists_ops
  on public.pick_lists for all to authenticated
  using (public.is_warehouse_ops() or public.is_orders_staff())
  with check (public.is_warehouse_ops() or public.is_orders_staff());

drop policy if exists pick_list_lines_ops on public.pick_list_lines;
create policy pick_list_lines_ops
  on public.pick_list_lines for all to authenticated
  using (public.is_warehouse_ops() or public.is_orders_staff())
  with check (public.is_warehouse_ops() or public.is_orders_staff());

drop policy if exists stock_transfers_ops on public.stock_transfers;
create policy stock_transfers_ops
  on public.stock_transfers for all to authenticated
  using (public.is_warehouse_ops())
  with check (public.is_warehouse_ops());

drop policy if exists stock_transfer_lines_ops on public.stock_transfer_lines;
create policy stock_transfer_lines_ops
  on public.stock_transfer_lines for all to authenticated
  using (public.is_warehouse_ops())
  with check (public.is_warehouse_ops());

comment on table public.pick_lists is 'Apolo Logística Fase 4: listas de picking.';
comment on table public.stock_transfers is 'Apolo Logística Fase 4: transferencias entre almacenes.';
