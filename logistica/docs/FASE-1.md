# Apolo Logística — Fase 1 (Cimientos)

## Objetivo

Base técnica para multi-almacén y nuevos roles, sin romper catálogo, cotizaciones ni inventario legacy.

## Entregado en código

- SQL: `logistica/sql/001_logistics_foundation.sql` y espejo `Apolos/supabase_logistics_foundation.sql`
- Tablas: `warehouses`, `warehouse_stock`, `audit_events`
- Extensión: `inventory_movements.warehouse_id`, `ref_type`, `ref_id`
- Seed: `WH-01` (default) y `WH-02`
- Backfill de stock al WH default (dual-read; no altera `products.stock`)
- Roles staff: `supervisor`, `repartidor` (+ existentes)
- UI: `/admin/logistica`, `/admin/logistica/almacenes`
- Lib: `Apolos/lib/logistics/warehouses.ts`

## Acción manual requerida

1. Abrir Supabase → SQL Editor.
2. Ejecutar el contenido de `Apolos/supabase_logistics_foundation.sql`.
3. Recargar `/admin/logistica/almacenes` (deben verse 2 bodegas).

Sin connection string Postgres completo en el entorno local, la migración no se puede aplicar desde scripts automáticamente.

## Dual-read

| Fuente | Uso actual |
|--------|------------|
| `products.stock` / presentaciones | Catálogo público, inventario admin legacy |
| `warehouse_stock` | Panel de almacenes (Fase 1) |

La unificación de escritura queda para Fase 4 (picking/transferencias).

## Roles y rutas

| Rol | Landing | Almacenes |
|-----|---------|-----------|
| admin | `/admin` | sí |
| supervisor | `/admin/logistica` | sí |
| almacen | `/admin/inventario` | sí |
| vendor | `/admin/cotizaciones` | hub sí / almacenes no |
| repartidor | `/admin/logistica` | hub sí / almacenes no |
| editor | `/admin/paginas` | no logística operativa |

## Siguiente fase (2)

CRM clientes + geolocalización + visitas comerciales.
