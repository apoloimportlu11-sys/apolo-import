-- Ampliar users.role para personal de logística (supervisor / almacen / repartidor).
-- En el entorno actual el check solo admite admin|editor|vendor|cliente.
-- Idempotente.

do $$
declare
  def text;
begin
  select pg_get_constraintdef(oid) into def
  from pg_constraint
  where conrelid = 'public.users'::regclass
    and conname = 'users_role_check';

  if def is null then
    alter table public.users
      add constraint users_role_check
      check (role in ('admin', 'editor', 'vendor', 'cliente', 'supervisor', 'almacen', 'repartidor'));
    return;
  end if;

  if def ilike '%repartidor%' and def ilike '%supervisor%' and def ilike '%almacen%' then
    raise notice 'users_role_check ya incluye roles de logística';
    return;
  end if;

  alter table public.users drop constraint users_role_check;
  alter table public.users
    add constraint users_role_check
    check (role in ('admin', 'editor', 'vendor', 'cliente', 'supervisor', 'almacen', 'repartidor'));
end $$;

comment on constraint users_role_check on public.users is
  'Roles tienda + logística: admin editor vendor cliente supervisor almacen repartidor';
