# Cierre RLS de `customers` + permisos vendor (local)

**Estado:** `008` **v5** + parche SELECT RETURNING **aplicado y verificado** en vivo (2026-12-08). `008_customers_vendor_rls_verify.sql` OK (ROLLBACK).

### v4 (+ correcciones finales)
- `INSERT`/`UPDATE` autenticados solo columnas comerciales.
- TS: **sin UPSERT** en hoja; `UPDATE … eq(id)`; secundaria `is_primary: false`.
- Reasignación manager + validación `default_seller_id` en INSERT (quotes con NULL OK).
- `sheet_extra` recursivo; verify ANON con EXCEPTION + ROW_COUNT; denegaciones inesperadas re-lanzan.

## Archivos

| Archivo | Cambio |
|---|---|
| `logistica/sql/008_customers_vendor_rls.sql` | RLS, triggers, RPC `crm_create_my_establishment`, grants |
| `logistica/sql/008_customers_vendor_rls_verify.sql` | Pruebas SQL con `ROLLBACK` |
| `lib/logistics/customers.ts` | `crmSheetCapabilities`, strip campos admin, RPC/alta vendor, soft-delete/assign solo manager |
| `app/admin/logistica/clientes/page.tsx` | UI: editar/crear vs archivar/libros/import replace |
| `lib/admin-permissions.ts` | **Sin cambios** |
| `app/api/quotes/route.ts` | **Sin cambios** (sigue service_role) |

## Cómo aplicar (manual, cuando se autorice)

1. (Recomendado) Ejecutar antes el dump §11 de `FASE-A-AUDITORIA-SEGURIDAD.md`.
2. Opcional: aplicar `006_seller_rls.sql` si aún no está (assignments/locations/orders).
3. Pegar `008_customers_vendor_rls.sql` en SQL Editor.
4. Ejecutar `008_customers_vendor_rls_verify.sql` (debe hacer `ROLLBACK` y `OK`).
5. Probar UI: vendor cartera / alta / no archivar; admin global; `POST /api/quotes`.

## Matriz

| Acción | Admin/Supervisor | Vendor | Anon |
|---|---|---|---|
| SELECT | Global | Cartera | No |
| INSERT | Sí | Solo a sí (`default_seller_id=auth.uid()` + assignment) | No (quotes = service_role) |
| UPDATE comercial | Sí | Solo cartera | No |
| `is_active` / `default_seller_id` / reassign | Sí | No (trigger) | No |
| Soft-delete UI | Sí | No | — |

## Pruebas locales ejecutables sin BD

- Capacidades TS: script `logistica/docs/_crm_caps_selftest.mjs` (ver resultados abajo en la entrega del agente).
- SQL verify: pendiente de ejecución en Supabase.
- Cotizaciones / móvil: no regresionados en código; validación live tras aplicar 008.

## Riesgos restantes

1. Hasta aplicar `008`, la UI vendor es más estricta pero **RLS live puede seguir abierta** → un cliente malicioso aún podría intentar SELECT/UPDATE directo.
2. `006` no aplicado → assignments/locations/orders pueden seguir amplios (fuera del alcance estricto de este cierre, pero relacionado).
3. Policies live desconocidas de `customers`/`users` (Fase A PENDIENTE) — `008` hace `DROP` de **todas** las policies actuales de `customers` antes de recrear; revisar dump previo.
4. RPC debe existir para el camino feliz vendor; hay fallback INSERT + trigger si `PGRST202`.
5. `sheet_extra` en altas vendor se aplica en un UPDATE posterior; si falla a medias, queda el cliente sin extras.
