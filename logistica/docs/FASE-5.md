# Apolo Logística — Fase 5 (Rutas y entregas)

## Objetivo

Última milla: rutas diarias, asignación de repartidor, paradas y prueba de entrega (POD) con GPS.

## Entregado

- SQL: `logistica/sql/005_routes_delivery.sql` / `Apolos/supabase_logistics_routes.sql`
- Tablas: `delivery_routes`, `route_stops`
- Columna `orders.delivery_route_id`
- Lib: `Apolos/lib/logistics/routes.ts`
- UI: `/admin/logistica/rutas` y detalle `/admin/logistica/rutas/[code]`

## Flujo

1. Pedido en **listo despacho** (tras picking)
2. Crear ruta → elegir repartidor + pedidos
3. **Iniciar ruta** → pedidos pasan a `en_ruta`
4. Repartidor marca **Entregado / Parcial / Fallido** (+ GPS opcional + notas)
5. **Cerrar ruta** cuando no queden paradas pendientes

## Roles

| Rol | Acceso |
|-----|--------|
| admin / supervisor / almacén | Crear, iniciar, cerrar rutas |
| repartidor | Ver sus rutas y registrar entregas |

## Acción manual

Ejecutar `supabase_logistics_routes.sql` en Supabase SQL Editor.

## Siguiente (Fase 6)

Optimización de secuencia / reportes logísticos (KPIs).
