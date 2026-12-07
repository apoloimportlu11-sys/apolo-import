-- Piloto de campo: pedidos de la cartera y foto del establecimiento.
-- Ejecutar en el SQL Editor de Supabase después de 006, 008 y 011.

alter table public.customers
  add column if not exists photo_url text;

comment on column public.customers.photo_url is 'Foto del local tomada por el vendedor en la visita.';

grant update (photo_url) on table public.customers to authenticated;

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
      )
  );
$$;

drop policy if exists orders_select_scoped on public.orders;
create policy orders_select_scoped
  on public.orders
  for select
  to authenticated
  using (
    public.is_warehouse_ops()
    or seller_user_id = auth.uid()
    or public.seller_can_access_customer(customer_id)
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'customer-photos',
  'customer-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists customer_photos_public_read on storage.objects;
drop policy if exists customer_photos_insert_own on storage.objects;
drop policy if exists customer_photos_update_own on storage.objects;
drop policy if exists customer_photos_delete_own on storage.objects;

create policy customer_photos_public_read
  on storage.objects for select
  to public
  using (bucket_id = 'customer-photos');

create policy customer_photos_insert_own
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'customer-photos'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and public.seller_can_access_customer(((storage.foldername(name))[1])::uuid)
  );

create policy customer_photos_update_own
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'customer-photos'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and public.seller_can_access_customer(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'customer-photos'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and public.seller_can_access_customer(((storage.foldername(name))[1])::uuid)
  );

create policy customer_photos_delete_own
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'customer-photos'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and public.seller_can_access_customer(((storage.foldername(name))[1])::uuid)
  );
