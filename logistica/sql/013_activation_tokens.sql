-- Códigos de activación de un solo uso.
-- En la base solo va el hash. El código en claro se muestra una vez al crear la ficha.
-- Ejecutar después de 012_staff_profile.sql.

create extension if not exists "pgcrypto";

create table if not exists public.account_activation_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists account_activation_tokens_user_idx
  on public.account_activation_tokens (user_id, created_at desc);

alter table public.account_activation_tokens enable row level security;

revoke all on table public.account_activation_tokens from public, anon, authenticated;

comment on table public.account_activation_tokens is 'Hash de activación. Sin políticas para el cliente; solo el servidor con service role.';
