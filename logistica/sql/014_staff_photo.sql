-- Foto del personal y actualización de teléfono desde la app.
-- La clave de acceso no se guarda aquí: solo vive en Auth y se muestra una vez.
-- Ejecutar en el SQL Editor de Supabase después de 012_staff_profile.sql.

alter table public.users
  add column if not exists photo_url text;

comment on column public.users.photo_url is 'URL pública de la foto del carnet. La persona la sube al entrar a la app.';
comment on column public.users.must_change_password is 'Reservado. Las fichas nuevas entran con la clave que entrega el administrador.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'staff-photos',
  'staff-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists staff_photos_public_read on storage.objects;
drop policy if exists staff_photos_insert_own on storage.objects;
drop policy if exists staff_photos_update_own on storage.objects;
drop policy if exists staff_photos_delete_own on storage.objects;

create policy staff_photos_public_read
  on storage.objects for select
  to public
  using (bucket_id = 'staff-photos');

create policy staff_photos_insert_own
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'staff-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy staff_photos_update_own
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'staff-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'staff-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy staff_photos_delete_own
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'staff-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create or replace function public.update_own_staff_profile(p_phone text, p_photo_url text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  digits text;
begin
  if auth.uid() is null then
    raise exception 'Sesión requerida.';
  end if;

  digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(digits) < 6 or length(digits) > 15 then
    raise exception 'Confirma un teléfono válido.';
  end if;

  if p_photo_url is null or length(btrim(p_photo_url)) < 12 or length(p_photo_url) > 500 then
    raise exception 'Falta la foto.';
  end if;
  if btrim(p_photo_url) !~ '^https://' then
    raise exception 'La foto no es válida.';
  end if;

  update public.users
     set phone = btrim(p_phone),
         photo_url = btrim(p_photo_url),
         updated_at = now()
   where id = auth.uid();

  if not found then
    raise exception 'No está tu ficha.';
  end if;
end;
$$;

revoke all on function public.update_own_staff_profile(text, text) from public, anon;
grant execute on function public.update_own_staff_profile(text, text) to authenticated;
