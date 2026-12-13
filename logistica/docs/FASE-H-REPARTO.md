# Fase H — Reparto en campo

**Estado:** centro de despacho en `/logistica/reparto` + app `mobile-reparto/` (2026-12-10)

## Flujo operativo (director)

```text
Vendedor (móvil)          Hub logística                    Repartidor (móvil)
registra pedido      →    Cola de despacho            →    Ruta del día
status confirmado         alista → arma ruta → inicia      entrega / rebote / cobro / fotos
```

1. Pedidos de campo entran en **confirmado** (marcador `[movil_campo]`).
2. En `/logistica/reparto` → pestaña **Cola**: se ven con productos, zona y vendedor.
3. Admin/supervisor selecciona pedidos + repartidor → **Crear ruta** (promueve a `listo_despacho` si hace falta).
4. **Iniciar** ruta → pedidos `en_ruta`; aparecen en Apolo Repartidor.
5. Jornada móvil, en orden: recojo en agencia (cantidades vs pedido), placa y foto del vehículo, recién ahí las paradas. El API de cierre rechaza la parada si la ruta no está `en_curso` o, con SQL `025`, si falta recojo o transporte.
6. La app prioriza la ruta de hoy si está `planificada` o `en_curso`. Si no hay, o la de hoy ya está cerrada, muestra la última abierta (aunque sea de otro día) y avisa la fecha. «Entregar» y «Abrir» no aparecen mientras falte recojo o transporte.
7. POD móvil: destinatario, cobro (efectivo/Yape/transferencia; IAP sigue disponible), rebote, fotos.
   - Geocerca ~120 m: el formulario solo se habilita al llegar al local (GPS destino).
   - Cierre vía `/api/logistica/delivery/close` → descuenta stock (`delivery_salida`) si no hubo picking previo.
8. Informe de jornada en la app (`/jornada`): productos entregados, parciales y rebotados, más totales de efectivo, Yape y transferencia. Cerrar jornada solo sin paradas abiertas.
9. Hub: ficha de ruta con recojo, placa y esos tres totales. Si el recojo trae faltantes o sobrantes, la fila lo marca con «N diferencias en el recojo». Al expandir aparece la tarjeta «Jornada del repartidor» (esperado vs recibido con notas, observación general, placa y foto del vehículo, productos entregados / parciales / rebotados) y después el POD de cada parada (hora, cobro, receptor, fotos, stock). Pestaña Rebotes aparte.
10. Hub: admin/supervisor tienen «Cerrar ruta» en las rutas `en_curso` (pide confirmación; falla si quedan paradas pendientes o en camino).
11. Pantalla antigua `/admin/logistica/rutas/[code]`: para el rol repartidor no muestra los botones de cierre hasta que haya recojo y transporte, y `updateStopDelivery` lo valida. Es un control del lado del navegador; la garantía real está en `/api/logistica/delivery/close`.
12. Stock al entregar: antes de descontar se comprueba que el almacén cubra todas las líneas. Si no alcanza, la entrega igual queda registrada (el repartidor no ve error), la respuesta trae `stock.skippedReason = "stock_pendiente"` con el detalle, se anota `audit_events` `delivery_stock_pendiente` y el hub marca la parada con «Stock sin descontar». Si el pedido ya tenía picking completado, no se descuenta dos veces (`picking_previo`).
13. Hub, pestaña «Reporte» (admin/supervisor): filtros desde/hasta (atajos Hoy, 7 y 30 días) y repartidor; tarjetas de totales, tabla por repartidor, tabla de rutas del período con alertas (diferencias de recojo, stock sin descontar), rebotes del período y exportación CSV (una fila por ruta). Hasta 500 rutas por consulta.

## SQL

- `021_delivery_pod.sql` + `021b_delivery_evidences_storage.sql` (POD + evidencias)
- `022_users_role_staff.sql` (rol `repartidor` en `users`)
- `023_route_stop_dest.sql` (destino GPS por parada)
- `024_delivery_geofence_stock.sql` (`stock_applied_at`, `arrival_meters`)
- `025_delivery_shift.sql` (recojo, vehículo, Yape, foto `route/{id}/`) — aplicar en SQL Editor

## Apps

| Superficie | Path |
|---|---|
| Hub despacho | `/logistica/reparto` |
| Personal (alta repartidor) | `/logistica/vendedores` |
| App móvil | `mobile-reparto/` (`:5174`) |

## Nota de producto

El picking de almacén (`/admin/logistica/picking`) sigue existiendo para stock formal. El hub de reparto puede **alistar sin picking** con nota `[despacho_hub]` para el flujo de campo/directo.
