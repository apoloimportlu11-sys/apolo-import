# Apolo Logística — Fase 4 (Picking y transferencias)

## Objetivo

Preparar pedidos (picking), descontar stock por almacén y mover inventario entre bodegas.

## Entregado

- SQL: `logistica/sql/004_picking_transfers.sql` / `Apolos/supabase_logistics_picking.sql`
- Tablas: `pick_lists`, `pick_list_lines`, `stock_transfers`, `stock_transfer_lines`
- Columna `orders.pick_list_id`
- Libs: `stock.ts`, `picking.ts`, `transfers.ts`
- UI: `/admin/logistica/picking`, detalle, `/admin/logistica/transferencias`
- Botón **Crear picking** en detalle de pedido

## Acción manual

1. Ejecutar `supabase_logistics_picking.sql` en Supabase
2. Pedido confirmado → **Crear picking** (o desde menú Picking)
3. Marcar cantidades → **Completar y descontar stock**
4. (Opcional) Transferencias entre WH-01 y WH-02

## Efecto en inventario

Al completar picking / confirmar transferencia:

1. Actualiza `warehouse_stock`
2. Refleja delta en `products` / `product_presentations` (dual-write)
3. Inserta `inventory_movements` con `warehouse_id` + `ref_type`/`ref_id`
4. Pedido pasa a `listo_despacho`

## Siguiente (Fase 5)

Rutas, asignación de repartidores y seguimiento de entregas.
