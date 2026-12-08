# Sprint móvil — plan de trabajo activo (campo)

**Fecha acuerdo:** 2026-12-08  
**Estado:** plan activo — pasos **1 y 2 en código**; paso 3 (cartera zona) pendiente.  
**Contexto resuelto:** mapa del vendedor + zona de cobertura (Z6 / G1–G3).  
**Fuera de este bloque:** reparto, picking avanzado, offline SQLite completo.

Relacionado: [VISION-MONITOREO-VS-CAMPO.md](./VISION-MONITOREO-VS-CAMPO.md), DEC-014, [SPRINT-01-ZONAS-TRAZA.md](./SPRINT-01-ZONAS-TRAZA.md).

---

## Orden acordado (siguiente bloque)

El flujo del vendedor en móvil se construye en este orden. No reordenar sin acuerdo explícito.

### 1) Alta de establecimiento — implementado (WHO-22)

- Ruta móvil: `/clientes/nuevo` (`NewCustomerPage` + `createFieldEstablishment`).
- RPC `crm_create_my_establishment` → assignment (trigger) → `customer_locations` (GPS) → bucket `customer-photos` (fachada + referencia).
- Fotos **obligatorias** (2): fachada → `photo_url`; referencia → `sheet_extra.photo_referencia`.
- Sin GPS válido no se completa el alta (necesario para pin en `/logistica/mapa`).
- Zona de cobertura ≠ lista automática de locales: este alta es cómo entran locales nuevos a la cartera real.

### 2) Registro de pedido (venta de campo) — implementado (WHO-24)

- Móvil `/pedidos/nuevo`: catálogo + presentación + cantidad → `createSellerOrder` (`orders` + `order_lines`, status `confirmado`).
- Notes marcadas con `[movil_campo]` para el feed del hub.
- Hub `/logistica`: `FieldOrdersFeed` (detalle inline) + alerta → `/logistica/pedidos` (sin salir a admin).
- Salidas por cliente: `/logistica/salidas` + bloque en ficha de establecimiento tras picking.
- Señal ámbar (pedido) / verde (alta) en mapa + leyenda «Historia de colores».

### 3) Cartera de clientes (zona → locales concretos)

- Hoy el vendedor tiene **zona de cobertura**; falta asignarle la **cartera** de clientes de esa zona (locales concretos a visitar).
- Supervisor/admin asigna cartera (assignments / rutas); el móvil solo lista lo asignado + altas propias.
- Completa el puente: zona (dónde cubrir) + cartera (a quién visitar) + pedidos (qué pidieron).

---

## Mapeo a historias previas

| Orden | Historia cercana | Notas |
|---|---|---|
| 1 | **M3** (alta establecimiento) adelantada | Antes estaba en P2; ahora es **primer** ítem del bloque móvil |
| 2 | **M1** (pedidos móvil) + aviso hub | Incluye feed/alerta en `/logistica`; admin opcional |
| 3 | Cartera / assignments (complemento Z6) | No confundir con “ver todos los de la zona” |

**M2** (sync visitas F.1: checkout/evidencias) queda **después** de este bloque o en paralelo solo si no bloquea 1–3.  
**R1** reparto: después, con OK explícito.

---

## Criterios de aceptación (DoD del bloque)

- [x] Alta móvil con fotos obligatorias → pin/cliente visible en `/logistica/mapa` sin pasos manuales extra. (código listo; validar en dispositivo/piloto)
- [x] Pedido móvil con líneas de catálogo → visible en logística (qué producto / local / vendedor) sin redirigir a admin.
- [x] Existe mecanismo de aviso en logística al crear pedido de campo (lista/feed como mínimo; email/push opcional después).
- [ ] Vendedor con zona ve/opera solo cartera asignada + locales que él dio de alta; no dump de toda la zona.
- [ ] Reparto no incluido en este bloque.

---

## Board rápido

```text
ACTIVO (móvil)     |  HECHO                      |  DESPUÉS
3 Cartera zona     |  1 Alta + fotos (M3)        |  M2 visitas F.1
                   |  2 Pedido + aviso (M1)      |  L1 / R1
```
