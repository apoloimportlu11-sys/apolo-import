# Fase H — Reparto en campo (puente)

**Estado:** en implementación post-100% logística (2026-12-09)  
**Base:** tablas `delivery_routes` + `route_stops` (sin tablas nuevas).

## Alcance

1. **Web `/logistica/reparto`:** listar rutas, crear ruta desde pedidos `listo_despacho`, asignar repartidor, iniciar ruta, ver avance de paradas.
2. **Móvil `/reparto`:** superficie para rol `repartidor` — ruta del día, marcar entregado/parcial/fallido.
3. No duplicar el módulo admin; el hub de logística es el puente operativo.

## DoD

- Admin/supervisor puede armar una ruta y asignar conductor.
- Repartidor ve sus paradas y actualiza estado con GPS opcional.
- Pedidos reflejan `en_ruta` / `entregado` / `fallido` vía `updateStopDelivery`.
