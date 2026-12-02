# Asignación piloto — 3 clientes al vendor

**Estado:** aplicado y verificado en vivo (2026-12-02). `customer_assignments = 3` y `default_seller_id = 3` para el vendor.

SQL: [`../sql/007_pilot_vendor_assignment.sql`](../sql/007_pilot_vendor_assignment.sql)

## Vendedor

| Campo | Valor |
|-------|-------|
| UUID | `2c65e816-2284-4c8c-abe8-5680e4535f84` |
| Rol | `vendor` |
| Activo | sí |

No se incluyen email ni credenciales.

Admin usado solo como `assigned_by` (auditoría): `17d6b568-a91b-47b9-84ce-fe6c7d006198`.

## Clientes seleccionados (activos, sin asignación)

Criterio: activos, `default_seller_id` nulo, sin filas en `customer_assignments`, con teléfono + dirección + zona + documento, zonas distintas.

| # | UUID | Nombre | Zona | Contacto |
|---|------|--------|------|----------|
| 1 | `04004e45-d5d0-4cba-8b02-155e1fd058c4` | Agroferreteria Khen | Constitucion | Khen Vela Ayala |
| 2 | `cccd6020-a603-47b5-9705-917f829e080a` | Arzapalo Malois | Chanchamayo | Cesar Campos Arzapalo |
| 3 | `c3efc90f-6408-4f03-886f-21cca876f5b4` | Automotriz Miguel | Ayacucho | Miguel Choccehuanca Huajayllo |

Los tres pertenecen al workbook por defecto `00000000-0000-4000-8000-000000000001`.

## Estructura real de la asignación

La app y el SQL de CRM usan **dos mecanismos a la vez** (ver `assignCustomerSeller` en `Apolos/lib/logistics/customers.ts` y `002_crm_field.sql`):

1. **`public.customer_assignments`**
   - Obligatorio: `customer_id`, `seller_user_id`
   - Default: `is_primary = true`, `id = gen_random_uuid()`, `created_at = now()`
   - Opcional: `assigned_by`
   - FK: `customer_id → customers.id` (cascade), `seller_user_id → users.id` (cascade), `assigned_by → users.id` (set null)
   - Único: `(customer_id, seller_user_id)`
   - Índice: `customer_assignments_seller_idx (seller_user_id)`

2. **`public.customers.default_seller_id`**
   - UUID nullable → `users.id` (on delete set null)
   - Índice: `customers_default_seller_idx`
   - En la piloto se actualiza **solo** ese campo (+ `updated_at`) en los 3 clientes

Lectura de cartera en código (`fetchCrmCustomers`): el vendedor ve un cliente si  
`default_seller_id = auth.uid()` **o** existe asignación en `customer_assignments`.

RLS post-`006` (según script del repo; el usuario indicó que ya se aplicó):

- `INSERT/UPDATE/DELETE` en `customer_assignments`: solo `is_crm_manager()` (admin/supervisor)
- `SELECT` de asignaciones: manager o `seller_user_id = auth.uid()`
- Acceso de cartera en visitas/pedidos: `seller_can_access_customer()` = manager **o** asignación **o** `default_seller_id`

No hay triggers documentados en el repo sobre `customers` / `customer_assignments` para esta asignación. No se inventaron triggers.

## UI administrativa

- Existe lógica reutilizable: `fetchSellers` y `assignCustomerSeller` en `lib/logistics/customers.ts`.
- En `/admin/logistica/clientes` **no** hay llamadas a esas funciones en el código actual (el “Asignar” de la hoja es de zonas/columnas, no de vendedor).
- Conclusión: hoy la asignación piloto debe hacerse por SQL (o service role / SQL Editor). Un admin autenticado podría insertar asignaciones vía PostgREST si el `006` está aplicado; el panel no ofrece el botón de “asignar vendedor” en esta pantalla.

## Cómo ejecutar (manual)

1. Abrir Supabase → SQL Editor.
2. Pegar `logistica/sql/007_pilot_vendor_assignment.sql`.
3. El script termina en **`ROLLBACK`** por defecto: sirve para validar guardas y ver el `SELECT` de verificación sin persistir.
4. Cuando se quiera aplicar de verdad: comentar `rollback;` y descomentar `commit;`.
5. El bloque de reverso al final deshace solo estos 3 clientes.

## Consultas de verificación (después de un COMMIT)

```sql
select c.id, c.name, c.zone, c.default_seller_id, a.seller_user_id, a.is_primary, a.assigned_by
from public.customers c
join public.customer_assignments a on a.customer_id = c.id
where a.seller_user_id = '2c65e816-2284-4c8c-abe8-5680e4535f84'
order by c.name;

select count(*) from public.customer_assignments
where seller_user_id = '2c65e816-2284-4c8c-abe8-5680e4535f84';
-- esperado: 3

select count(*) from public.customers
where default_seller_id = '2c65e816-2284-4c8c-abe8-5680e4535f84';
-- esperado: 3
```

## Riesgos / incompatibilidades

1. **`customers` sin RLS demostrado en el repo.** Actualizar `default_seller_id` desde el SQL Editor (rol postgres/service) no depende de RLS. Si alguien intenta la misma actualización como `vendor` autenticado, el resultado depende de políticas de `customers` no versionadas aquí.
2. **Tras el `006`, solo admin/supervisor pueden insertar en `customer_assignments`.** El SQL Editor con privilegios de servicio no tiene ese límite. Un JWT de vendor no podrá autoasignarse cartera.
3. **UI incompleta:** no hay pantalla admin de “asignar vendedor” cableada; este SQL es el camino operativo actual.
4. **Sin GPS:** los 3 clientes no tienen filas en `customer_locations`; el mapa móvil seguirá con datos ficticios hasta que se carguen coordenadas.
5. **Cartera mínima:** con solo 3 clientes, la prueba móvil real (si se conecta Supabase) verá solo esos tres cuando el filtro/RLS de cartera esté activo.
6. **No se modificaron** roles, RLS, funciones ni el resto de los 439 clientes.
