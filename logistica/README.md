# Apolo Logística

Módulo de logística administrativa integrado al panel de **Apolos** (`/admin/logistica`).

Esta carpeta versiona:

- `docs/` — auditoría, fases y snapshots de schema
- `sql/` — migraciones a ejecutar en Supabase

El código de UI y permisos vive en `Apolos/` para reutilizar auth, productos e inventario.

## Arranque Fase 1

1. Ejecutar en Supabase SQL Editor: [`sql/001_logistics_foundation.sql`](sql/001_logistics_foundation.sql)
2. Abrir el panel → **Logística → Almacenes**
3. Verificar `WH-01` y `WH-02`

Ver detalle en [`docs/FASE-1.md`](docs/FASE-1.md).

## Arranque Fase 2

1. Ejecutar [`sql/002_crm_field.sql`](sql/002_crm_field.sql) (espejo: `Apolos/supabase_logistics_crm_field.sql`)
2. Panel → **Logística → Clientes** y **Visitas**
3. Crear cliente, asignar vendedor, capturar GPS y registrar visita

Ver detalle en [`docs/FASE-2.md`](docs/FASE-2.md).

## Arranque Fase 3

1. Ejecutar [`sql/003_orders.sql`](sql/003_orders.sql) (espejo: `Apolos/supabase_logistics_orders.sql`)
2. En una cotización del admin → **Convertir a pedido**
3. Revisar **Logística → Pedidos**

Ver detalle en [`docs/FASE-3.md`](docs/FASE-3.md).

## Arranque Fase 4

1. Ejecutar [`sql/004_picking_transfers.sql`](sql/004_picking_transfers.sql) (espejo: `Apolos/supabase_logistics_picking.sql`)
2. En un pedido → **Crear picking** → completar y descontar stock
3. Opcional: **Logística → Transferencias** entre almacenes

Ver detalle en [`docs/FASE-4.md`](docs/FASE-4.md).

## Arranque Fase 5

1. Ejecutar [`sql/005_routes_delivery.sql`](sql/005_routes_delivery.sql) (espejo: `Apolos/supabase_logistics_routes.sql`)
2. Pedidos en **listo despacho** → **Logística → Rutas → Nueva ruta**
3. Iniciar ruta y registrar entregas (POD + GPS)

Ver detalle en [`docs/FASE-5.md`](docs/FASE-5.md).

## Fase 6 (sin SQL nuevo)

1. Abrir **Logística → Reportes logísticos**
2. En una ruta planificada: **Optimizar secuencia** (si hay coordenadas)

Ver detalle en [`docs/FASE-6.md`](docs/FASE-6.md).

## Campo — personal y activación

1. Ejecutar [`sql/012_staff_profile.sql`](sql/012_staff_profile.sql).
2. Ejecutar [`sql/013_activation_tokens.sql`](sql/013_activation_tokens.sql).
3. En `/logistica/vendedores`, un administrador o supervisor crea la ficha.
4. El usuario queda en mayúsculas: primer nombre completo, 3 letras del segundo nombre y de cada apellido, más los 3 últimos dígitos del DNI (`LUISCARCUNMEN753`). No cambia.
5. La clave es de 6 dígitos más una letra del nombre (`482913L`). Se muestra **una vez** al crear la ficha o al pulsar **Nueva clave**. No se elige en `/logistica/activar`.
6. Ejecutar [`sql/014_staff_photo.sql`](sql/014_staff_photo.sql). En la app, la persona confirma el teléfono, sube su foto y guarda el fotocheck.

El DNI no es la contraseña. Supabase guarda un correo interno derivado del usuario; nadie lo escribe.

Vendedor y repartidor exigen DNI de 8 dígitos. El servidor consulta RENIEC y guarda ese nombre. La clave no va al navegador. En `.env.local`:

```
RENIEC_API_KEY=la-clave-del-proveedor
RENIEC_API_URL=https://api.decolecta.com/v1/reniec/dni?numero={dni}
```

`{dni}` se reemplaza al consultar. Si el proveedor pide POST, agrega `RENIEC_API_METHOD=POST` y la URL del endpoint. Reinicia `npm run dev` después de guardar la clave.

## Campo — zonas de cobertura (Sprint 01)

1. Ejecutar [`sql/019_coverage_zones.sql`](sql/019_coverage_zones.sql) (dev pausado si deadlock).
2. Checklist [`sql/019_coverage_zones_checklist.sql`](sql/019_coverage_zones_checklist.sql).
3. UI: [`/logistica/zonas`](../app/logistica/zonas/page.tsx) — dibujar polígono + asignar vendedor (Z3/Z4).
4. Mapa vivo: capa «Cobertura» en `/logistica/mapa` (Z5).
5. GPS cimiento: [`sql/020_gps_pings.sql`](sql/020_gps_pings.sql) + checklist (pendiente aplicar). Emisión: [`docs/GPS-PINGS-EMISION.md`](docs/GPS-PINGS-EMISION.md).
6. Móvil Z6: mapa muestra cobertura asignada + solo pines de cartera.

`customers.zone` (texto) **no** otorga permisos. Linear: proyecto Sprint 01 Zonas.

## Campo — visitas operativas (Fase F.1)

1. Ejecutar [`sql/018a_visit_ops_schema.sql`](sql/018a_visit_ops_schema.sql).
2. Ejecutar [`sql/018b_visit_evidences_storage.sql`](sql/018b_visit_evidences_storage.sql).
3. Checklist [`sql/018_visit_ops_checklist.sql`](sql/018_visit_ops_checklist.sql).
4. Probar en `/logistica/visitas`: checkout, evidencias, validación.

Ver [`docs/FASE-F.md`](docs/FASE-F.md).

## Campo — equipos (Fase C.1)

1. Ejecutar [`sql/016_staff_teams.sql`](sql/016_staff_teams.sql).
2. Comprobar con [`sql/016_staff_teams_checklist.sql`](sql/016_staff_teams_checklist.sql).
3. Abrir `/logistica/equipos`: el admin crea equipos; admin/supervisor agregan miembros.
4. Fase C.2 (con `npm run dev` pausado): `017a` → `017b` → `017c` → `017d`, luego checklist `017_team_scope_checklist.sql`.

Ver [`docs/FASE-C.md`](docs/FASE-C.md).

## Campo — rutas comerciales

1. Ejecutar [`sql/011_field_routes.sql`](sql/011_field_routes.sql) en el SQL Editor de Supabase.
2. Abrir `/logistica/rutas`.
3. Un administrador o supervisor designa fecha, vendedor y el orden de establecimientos.

Estas rutas no son las de entrega (`delivery_routes`).

## Fase 0 móvil — RLS del vendedor

1. Leer [`docs/FASE-0-RLS.md`](docs/FASE-0-RLS.md) antes de ejecutar nada.
2. SQL Editor: [`sql/006_seller_rls.sql`](sql/006_seller_rls.sql)
3. Comprobar con [`sql/006_seller_rls_verify.sql`](sql/006_seller_rls_verify.sql) (hace `ROLLBACK`).

No cambia páginas de `Apolos/`. `public.customers` y `public.users` no entran en esta migración.
