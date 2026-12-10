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
5. POD móvil: destinatario, cobro (efectivo/transferencia/IAP), rebote, fotos.
   - Geocerca ~120 m: el formulario solo se habilita al llegar al local (GPS destino).
   - Cierre vía `/api/logistica/delivery/close` → descuenta stock (`delivery_salida`) si no hubo picking previo.
6. Hub: expandir ruta para ver POD (hora, cobro, receptor, fotos, stock) + pestaña Rebotes.

## SQL

- `021_delivery_pod.sql` + `021b_delivery_evidences_storage.sql` (POD + evidencias)
- `022_users_role_staff.sql` (rol `repartidor` en `users`)
- `023_route_stop_dest.sql` (destino GPS por parada)
- `024_delivery_geofence_stock.sql` (`stock_applied_at`, `arrival_meters`)

## Apps

| Superficie | Path |
|---|---|
| Hub despacho | `/logistica/reparto` |
| Personal (alta repartidor) | `/logistica/vendedores` |
| App móvil | `mobile-reparto/` (`:5174`) |

## Nota de producto

El picking de almacén (`/admin/logistica/picking`) sigue existiendo para stock formal. El hub de reparto puede **alistar sin picking** con nota `[despacho_hub]` para el flujo de campo/directo.
