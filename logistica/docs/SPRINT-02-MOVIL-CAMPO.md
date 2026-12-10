# Sprint móvil — plan de trabajo activo (campo)

**Fecha acuerdo:** 2026-12-08  
**Estado:** pasos **1–3 + M2 visitas + presencia/selfie** en código; validar piloto en dispositivo.  
**Contexto resuelto:** mapa del vendedor + zona de cobertura (Z6 / G1–G3) + geocerca/selfie (ver Sprint 03 post-cierre).  
**Cierre operativo:** [SPRINT-03-CIERRE-100.md](./SPRINT-03-CIERRE-100.md), [VISIT-PRESENCE.md](./VISIT-PRESENCE.md).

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

### 3) Cartera de clientes (zona → locales concretos) — implementado en web

- UI `/logistica/cartera`: elegir vendedor → ver/añadir/quitar locales en `customer_assignments`.
- Acceso desde nav **Cartera** y desde ficha de Vendedores.
- Zona de cobertura (polígono) sigue aparte en `/logistica/zonas`.
- Móvil ya lee solo `customer_assignments` (+ altas propias vía RPC).

### Separación de conceptos (2026-12-09) — rutas ≠ cartera ≠ ruta de hoy

| Concepto | Qué es | Dónde se gestiona |
|---|---|---|
| **Ruta comercial / zona** | Trazo geográfico (polígono GeoJSON) | `/logistica/zonas` (+ vista supervisión en `/logistica/rutas`) |
| **Cartera** | Locales asignados al vendedor | `/logistica/cartera` (`customer_assignments`) |
| **Ruta de hoy** | Intersección **cartera ∩ cobertura** | Calculada en móvil (`fetchTodayRoute`) |

Reglas:

1. **No** elegir locales en Rutas comerciales (UI de picking eliminada).
2. Locales solo se asignan en Cartera.
3. La ruta de hoy filtra por point-in-polygon: si un local de cartera está en Huancayo y el polígono del día es Cerro, **no** entra.
4. Locales fuera del trazo se cuentan y se avisan (`excludedOutsideZone`); no se listan como paradas.
5. Registros históricos en `field_routes` / `field_route_stops` quedan solo como legado de estado; ya no son la fuente de la lista del día.

### Diagnóstico vacío en móvil (2026-12-09)

Si la app dice que no hay locales en el trazo, revisar en orden:

1. ¿Hay filas en `customer_assignments` para ese vendedor? (`default_seller_id` solo no basta.)
2. ¿Hay `coverage_zone_assignments` a una zona **activa**?
3. ¿Los locales tienen `customer_locations.lat/lng`?
4. ¿Esos puntos caen **dentro** del GeoJSON (`[lng,lat]`)? El texto de zona del CRM (p. ej. “Tambo”) no implica estar dentro del polígono dibujado.

Script: `node --env-file=.env.local scripts/diagnose-today-route.mjs`

### Visitas, mapa y presencia (2026-12-09)

- Ruta de hoy / clientes → **mapa** (no editar por defecto); ficha con Editar / Navegar / Ver mapa.
- Mapa: CTA **Registrar** + **Navegar** (OSRM ruta más corta + ETA).
- Formulario visita: local fijado con `?cliente=`; geocerca **100 m**; override «sin verificación»; **selfie** obligatoria + fotos del local.
- Web: `/logistica/visitas/[id]` auditoría; badges En radio / Fuera / Sin verificación.
- SQL: `020_visit_presence_selfie.sql` (`presence_override`, `kind`).

---

## Mapeo a historias previas

| Orden | Historia cercana | Notas |
|---|---|---|
| 1 | **M3** (alta establecimiento) adelantada | Antes estaba en P2; ahora es **primer** ítem del bloque móvil |
| 2 | **M1** (pedidos móvil) + aviso hub | Incluye feed/alerta en `/logistica`; admin opcional |
| 3 | Cartera / assignments (complemento Z6) | No confundir con “ver todos los de la zona” |

**M2** (visitas check-in/checkout/evidencias + presencia/selfie): **hecho en código** (Sprint 03 + post-cierre).  
**R1** reparto: puente web + app dedicada `mobile-reparto/` (fork vendedor; POD SQL 021).

---

## Criterios de aceptación (DoD del bloque)

- [x] Alta móvil con fotos obligatorias → pin/cliente visible en `/logistica/mapa` sin pasos manuales extra. (código listo; validar en dispositivo/piloto)
- [x] Pedido móvil con líneas de catálogo → visible en logística (qué producto / local / vendedor) sin redirigir a admin.
- [x] Existe mecanismo de aviso en logística al crear pedido de campo (lista/feed como mínimo; email/push opcional después).
- [x] Vendedor con zona ve/opera solo cartera asignada + locales que él dio de alta; no dump de toda la zona. (web asignación + móvil portfolio; validar en piloto)
- [ ] Reparto no incluido en este bloque.

---

## Board rápido

```text
HECHO                                      |  SIGUIENTE
1 Alta · 2 Pedido · 3 Cartera              |  Piloto en teléfono
M2 visitas + geocerca + selfie             |  Aplicar SQL 020
L1 hub · reportes Recharts · auditoría     |  (humano)
H reparto puente web+móvil
```
