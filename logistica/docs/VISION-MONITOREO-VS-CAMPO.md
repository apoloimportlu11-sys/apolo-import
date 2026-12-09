# Visión: Logística (monitoreo) vs Móvil (campo)

**Fecha:** 2026-12-08  
**Estado:** decisión de producto (DEC-014). Guía el trabajo siguiente.

## Dos superficies, roles opuestos

| | `/logistica` (web) | App móvil vendedor |
|---|---|---|
| Para quién | Admin / supervisor | Vendedor en calle |
| Rol | **Monitorear** en vivo | **Operar** (registrar) |
| Pedidos | Ver qué pidió cada establecimiento | Crear pedido del local que visita |
| Establecimientos | Ver en mapa + ficha / historial | Solo los **asignados** + alta de **nuevos** |
| Mapa | Recorrido completo del vendedor + locales + zona | Su ruta del día + traza propia |
| Reparto | Fuera de alcance ahora | Fuera de alcance ahora |

## Zona ≠ cartera ≠ ruta de hoy

- **Rutas comerciales / zonas:** solo **geometría** (polígono / trazo de recorrido). No asignan locales.
- **Cartera:** establecimientos **concretos** en `customer_assignments` (UI `/logistica/cartera`).
- **Ruta de hoy (móvil):** intersección **cartera ∩ polígono(s) de cobertura** del vendedor. Un local de cartera fuera del trazo **no** aparece como parada del día (se informa el conteo excluido).
- Un vendedor con zona “Tambo” **no** ve automáticamente todos los `customers` de esa zona.
- En `/logistica/rutas` ya **no** hay “Elegir locales”; eso era la causa de mezclar Huancayo y Cerro el mismo día.
- En el mapa de campo, la zona se dibuja como cobertura; los pines de locales son solo los asignados (más los que él cree).

## Monitoreo en vivo (logística)

Debe poder verse, idealmente en un hub de mapa:

1. Posición actual del vendedor (si hay GPS en jornada).
2. **Polilínea del recorrido** (de dónde a dónde, por calles), no solo “último punto” o pins de visita.
3. Establecimientos visitados / pendientes de su ruta.
4. Pedidos asociados a establecimientos.
5. Supervisor/admin ven esto en tiempo casi real.

Stack de mapa: OSM/Leaflet está bien como base; se pueden añadir capas, clustering, geofencing u otros proveedores/plugins si ayudan al tracking. No auto-limitarse.

## Móvil (vendedor)

- Login → jornada / ruta asignada.
- Mapa: zona de cobertura + solo locales asignados + su traza.
- Acciones: registrar establecimiento nuevo, visita (check-in/out, notas, evidencias), pedido (local + productos).
- Sin catálogo global de todos los locales de la zona.
- Automatizar lo posible: ruta del día, deep-link a pedido desde visita, GPS de check-in, etc.

## Implicaciones técnicas (orden sugerido)

1. **Modelo de zona** (polígono + asignación vendedor/equipo) — SQL + UI admin/supervisor.
2. **GPS pings / traza** (`gps_pings` + última posición) — móvil emite; `/logistica/mapa` dibuja polilínea en vivo (Fase G reforzada).
3. **Cartera estricta en móvil** — UI y queries solo assignments + altas propias (RLS ya acota; la UI no debe listar por `zone`).
4. **Reorientar `/logistica`** — menos “operar visitas”, más monitoreo (KPIs, mapa vivo, pedidos, recorridos).
5. **Pedidos desde móvil** — persistencia real sobre `orders` con cliente de cartera.
6. Reparto: más adelante.

## Qué no hacer

- Usar `customers.zone` como permiso de lectura para el vendedor.
- Mostrar solo markers de visita y llamar a eso “seguimiento”.
- Meter operación pesada de calle en el hub de logística.
