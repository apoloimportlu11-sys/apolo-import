-- Apolo Logística — Asignación piloto (3 clientes → 1 vendor)
-- HISTÓRICO: ya aplicada y verificada en vivo (2026-12-02).
-- No volver a ejecutar salvo que se haya revertido antes.
-- El bloque de reverso al final sigue disponible.
--
-- Qué hace:
-- 1) Inserta 3 filas en public.customer_assignments
-- 2) Pone customers.default_seller_id en esos 3 clientes
-- Qué no hace:
-- - No cambia roles
-- - No modifica nombre/teléfono/dirección de clientes
-- - No toca RLS ni funciones
-- - No asigna el resto de la cartera
--
-- Reversible: el bloque de ROLLBACK al final (comentado) deshace solo esta piloto.

begin;

-- Identificadores reales leídos en vivo (2026-12-02).
-- vendor activo:
--   2c65e816-2284-4c8c-abe8-5680e4535f84
-- admin activo (assigned_by):
--   17d6b568-a91b-47b9-84ce-fe6c7d006198
-- clientes activos sin default_seller_id ni asignación previa:
--   04004e45-d5d0-4cba-8b02-155e1fd058c4  Agroferreteria Khen / Constitucion
--   cccd6020-a603-47b5-9705-917f829e080a  Arzapalo Malois / Chanchamayo
--   c3efc90f-6408-4f03-886f-21cca876f5b4  Automotriz Miguel / Ayacucho

-- Guardas: fallar si el vendor no existe o no es vendor activo.
do $$
begin
  if not exists (
    select 1
    from public.users u
    where u.id = '2c65e816-2284-4c8c-abe8-5680e4535f84'::uuid
      and u.role = 'vendor'
      and coalesce(u.is_active, true) = true
  ) then
    raise exception 'El UUID de vendedor no es un vendor activo';
  end if;
end $$;

-- Guardas: los 3 clientes deben existir, estar activos y sin vendedor por defecto.
do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.customers c
  where c.id in (
      '04004e45-d5d0-4cba-8b02-155e1fd058c4'::uuid,
      'cccd6020-a603-47b5-9705-917f829e080a'::uuid,
      'c3efc90f-6408-4f03-886f-21cca876f5b4'::uuid
    )
    and coalesce(c.is_active, true) = true
    and c.default_seller_id is null;

  if v_count <> 3 then
    raise exception 'Los 3 clientes piloto no están libres/activos (encontrados: %)', v_count;
  end if;

  if exists (
    select 1
    from public.customer_assignments a
    where a.customer_id in (
      '04004e45-d5d0-4cba-8b02-155e1fd058c4'::uuid,
      'cccd6020-a603-47b5-9705-917f829e080a'::uuid,
      'c3efc90f-6408-4f03-886f-21cca876f5b4'::uuid
    )
  ) then
    raise exception 'Ya existe una asignación para alguno de los clientes piloto';
  end if;
end $$;

insert into public.customer_assignments (
  customer_id,
  seller_user_id,
  is_primary,
  assigned_by
)
values
  (
    '04004e45-d5d0-4cba-8b02-155e1fd058c4'::uuid,
    '2c65e816-2284-4c8c-abe8-5680e4535f84'::uuid,
    true,
    '17d6b568-a91b-47b9-84ce-fe6c7d006198'::uuid
  ),
  (
    'cccd6020-a603-47b5-9705-917f829e080a'::uuid,
    '2c65e816-2284-4c8c-abe8-5680e4535f84'::uuid,
    true,
    '17d6b568-a91b-47b9-84ce-fe6c7d006198'::uuid
  ),
  (
    'c3efc90f-6408-4f03-886f-21cca876f5b4'::uuid,
    '2c65e816-2284-4c8c-abe8-5680e4535f84'::uuid,
    true,
    '17d6b568-a91b-47b9-84ce-fe6c7d006198'::uuid
  );

update public.customers
set
  default_seller_id = '2c65e816-2284-4c8c-abe8-5680e4535f84'::uuid,
  updated_at = now()
where id in (
  '04004e45-d5d0-4cba-8b02-155e1fd058c4'::uuid,
  'cccd6020-a603-47b5-9705-917f829e080a'::uuid,
  'c3efc90f-6408-4f03-886f-21cca876f5b4'::uuid
)
and default_seller_id is null;

-- Verificación dentro de la misma transacción
select
  c.id,
  c.name,
  c.zone,
  c.is_active,
  c.default_seller_id,
  a.seller_user_id,
  a.is_primary,
  a.assigned_by,
  a.created_at as assigned_at
from public.customers c
join public.customer_assignments a
  on a.customer_id = c.id
 and a.seller_user_id = '2c65e816-2284-4c8c-abe8-5680e4535f84'::uuid
where c.id in (
  '04004e45-d5d0-4cba-8b02-155e1fd058c4'::uuid,
  'cccd6020-a603-47b5-9705-917f829e080a'::uuid,
  'c3efc90f-6408-4f03-886f-21cca876f5b4'::uuid
)
order by c.name;

-- Debe devolver 3
select count(*) as assigned_rows
from public.customer_assignments
where seller_user_id = '2c65e816-2284-4c8c-abe8-5680e4535f84'::uuid;

-- Debe devolver 3
select count(*) as customers_with_default
from public.customers
where default_seller_id = '2c65e816-2284-4c8c-abe8-5680e4535f84'::uuid;

-- Si las verificaciones se ven bien, descomenta COMMIT y comenta ROLLBACK.
-- Por seguridad, esta versión deja ROLLBACK activo: no persiste nada al pegar/probar.
rollback;
-- commit;

-- ---------------------------------------------------------------------------
-- Reverso (ejecutar SOLO si ya hiciste COMMIT de la piloto)
-- ---------------------------------------------------------------------------
-- begin;
-- update public.customers
-- set default_seller_id = null, updated_at = now()
-- where id in (
--   '04004e45-d5d0-4cba-8b02-155e1fd058c4'::uuid,
--   'cccd6020-a603-47b5-9705-917f829e080a'::uuid,
--   'c3efc90f-6408-4f03-886f-21cca876f5b4'::uuid
-- )
-- and default_seller_id = '2c65e816-2284-4c8c-abe8-5680e4535f84'::uuid;
--
-- delete from public.customer_assignments
-- where seller_user_id = '2c65e816-2284-4c8c-abe8-5680e4535f84'::uuid
--   and customer_id in (
--     '04004e45-d5d0-4cba-8b02-155e1fd058c4'::uuid,
--     'cccd6020-a603-47b5-9705-917f829e080a'::uuid,
--     'c3efc90f-6408-4f03-886f-21cca876f5b4'::uuid
--   );
-- commit;
