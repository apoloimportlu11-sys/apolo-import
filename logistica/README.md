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

## Fase 0 móvil — RLS del vendedor

1. Leer [`docs/FASE-0-RLS.md`](docs/FASE-0-RLS.md) antes de ejecutar nada.
2. SQL Editor: [`sql/006_seller_rls.sql`](sql/006_seller_rls.sql)
3. Comprobar con [`sql/006_seller_rls_verify.sql`](sql/006_seller_rls_verify.sql) (hace `ROLLBACK`).

No cambia páginas de `Apolos/`. `public.customers` y `public.users` no entran en esta migración.
