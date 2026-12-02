# Apolo Logística — Fase 3 (Pedidos)

## Objetivo

Pedidos operativos con estados e historial, convirtiendo cotizaciones WhatsApp en pedidos de logística.

## Entregado

- SQL: `logistica/sql/003_orders.sql` / `Apolos/supabase_logistics_orders.sql`
- Tablas: `orders`, `order_lines`, `order_status_history`
- Columna `quotes.converted_order_id`
- UI: `/admin/logistica/pedidos` y detalle `/admin/logistica/pedidos/[code]`
- Botón **Convertir a pedido** en detalle de cotización
- Lib: `Apolos/lib/logistics/orders.ts`

## Acción manual

1. Supabase → SQL Editor
2. Ejecutar `supabase_logistics_orders.sql`
3. Abrir una cotización → **Convertir a pedido**
4. Revisar en `/admin/logistica/pedidos`

## Estados

`borrador → confirmado → en_preparacion → listo_despacho → en_ruta → entregado`  
(+ `parcial`, `fallido`, `cancelado`)

Fase 3 no descuenta stock aún (eso es Fase 4 con picking).

## Siguiente (Fase 4)

Picking, transferencias entre almacenes y movimientos con `warehouse_id`.
