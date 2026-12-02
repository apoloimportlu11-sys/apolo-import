# Apolo Logística — Fase 6 (Reportes y optimización ligera)

## Objetivo

Visibilidad operativa con KPIs y sugerencia simple de secuencia de paradas (nearest neighbor / Haversine).

## Entregado

- Lib: `Apolos/lib/logistics/reports.ts`
- UI: `/admin/logistica/reportes` (filtros 7 / 30 / 90 días)
- En detalle de ruta: botón **Optimizar secuencia** (requiere coords de clientes o GPS)
- Sin SQL nuevo (usa tablas de fases 1–5)

## KPIs incluidos

- Pedidos totales y por estado
- Éxito de entrega (%)
- Conversión cotización → pedido
- Visitas por vendedor
- Rutas / paradas / picking / transferencias
- Stock actual por almacén

## Optimización de ruta

Algoritmo nearest-neighbor sobre paradas con lat/lng (ubicación de cliente o check-in).  
No es VRP completo; sirve para 1–5 repartidores y pocas paradas.

## Acción

No hay migración SQL. Abrir `/admin/logistica/reportes` tras tener datos de fases anteriores.
