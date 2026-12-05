# Informe de implementación — Logística de campo

**Fecha:** 5 de diciembre de 2026  
**Ámbito:** módulo `/logistica` (hub de campo / CRM comercial)  
**Estado:** trabajo local (sin commit requerido en este informe)

---

## 1. Resumen ejecutivo

Se avanzó el módulo de logística de campo en tres bloques:

1. **Mapa en vivo** — cartografía real con clusters, filtros, geocodificación masiva y ficha de punto.
2. **Visitas operativas** — alta y edición de visitas con outcome, notas y check-in GPS desde `/logistica/visitas`, con puente desde el mapa.
3. **Hub de monitoreo (Fase 1 de producto)** — home `/logistica` reorientado a supervisión y reportes (no a check-in de calle).

Además se fijó la **visión de producto** y un **roadmap por fases** (monitoreo → rutas → cartera → campo vendor → repartidores).

---

## 2. Decisión de producto

| Tema | Decisión |
|------|----------|
| Rol de `/logistica` | Centro de **monitoreo y designación** (admin/supervisor) |
| Check-in de calle | Flujo de **vendedor / móvil** (Fase 4); hoy existe puente en `/logistica/visitas` |
| Datos | Solo cifras reales de Supabase; sin métricas inventadas |
| Fuera de alcance inmediato | Borrado de visitas, fotos/evidencias, ventas reales, cambio de RLS SQL |

Registrado en memoria: `DEC-011` (`.cursor/memory/decisions.md`).

### Roadmap acordado

| Fase | Objetivo | Estado |
|------|----------|--------|
| **1** | Hub de monitoreo en `/logistica` | **Hecho** |
| **2** | Designación de rutas a vendedores | Pendiente |
| **3** | Cartera / asignación de establecimientos | Pendiente |
| **4** | Campo del vendedor aparte (móvil/vendor) | Pendiente |
| **5** | Repartidores / entregas | Pendiente |

> Nota: las carpetas `logistica/docs/FASE-1.md` … `FASE-6.md` documentan el **cimiento de almacenes/warehouse** previo; este informe cubre el **hub de campo** (`/logistica`).

---

## 3. Mapa en vivo (`/logistica/mapa`)

### Qué se implementó

- Mapa Leaflet + OpenStreetMap con **clustering** (`leaflet.markercluster`).
- Filtros: locales, check-ins, precisión GPS, zona.
- Ficha de punto: coords, última visita, acciones (Google Maps, Ficha, Registrar visita, Actualizar/Eliminar GPS).
- Geocodificación vía `/api/logistica/geocode` (Nominatim) + «Registrar todos».
- Precisión guardada en `reference_note` (`geo:street|zone|city`).
- Cartera geocodificada: **162 / 162** establecimientos con GPS.

### Archivos principales

| Archivo | Rol |
|---------|-----|
| `app/logistica/mapa/page.tsx` | Página del mapa |
| `components/logistica/FieldMapBoard.tsx` | Contenedor mapa + lista |
| `components/logistica/FieldMapCanvas.tsx` | Canvas Leaflet + clusters |
| `components/logistica/FieldMapFilters.tsx` | Filtros |
| `components/logistica/FieldMapPointSheet.tsx` | Ficha del punto |
| `lib/logistics/field-read.ts` | Lectura de puntos / check-ins |
| `lib/logistics/geocode.ts` / `map-geo.ts` | Geocodificación y geo helpers |
| `app/api/logistica/geocode/route.ts` | API de geocode |

---

## 4. Visitas operativas (`/logistica/visitas`)

### Qué se implementó

- De solo lectura → **alta y edición** operativa.
- Formulario de campo: establecimiento, outcome, notas, lat/lng + «Mi ubicación».
- `createSalesVisit` (existente) + **`updateSalesVisit`** (nuevo).
- `seller_user_id` = usuario de sesión.
- Vendor: edita solo visitas propias (UI + RLS).
- Deep-link desde mapa: `/logistica/visitas?customer={id}` (preselecciona local).
- Sin borrado ni fotos en este pase.

### Verificación realizada

- Crear visita (Agroferreteria Khen) con GPS → aparece en lista y como check-in «V» en mapa.
- Editar outcome/notas → «Con interés» reflejado en lista y ficha del mapa.
- Puente «Registrar visita» desde ficha del mapa abre formulario con local precargado.

### Archivos principales

| Archivo | Rol |
|---------|-----|
| `lib/logistics/customers.ts` | `createSalesVisit` / `updateSalesVisit` |
| `components/logistica/FieldVisitForm.tsx` | Formulario create/edit |
| `app/logistica/visitas/page.tsx` | Lista + CTA Nueva visita / Editar |
| `components/logistica/FieldMapPointSheet.tsx` | CTA Registrar visita |

---

## 5. Hub de monitoreo — Fase 1 (`/logistica`)

### Qué se implementó

Home reescrito como **centro de control**:

1. Header «Monitoreo · reportes de campo» + CTAs: Revisar visitas, Mapa, Rutas, Vendedores.
2. **6 KPIs:** visitas hoy, últimos 7 días, pendientes, fallidas, cobertura GPS, vendedores.
3. Bloque **Atención** (alertas accionables o «Sin pendientes críticos»).
4. **Reportes recientes** (feed de visitas) + **Outcomes** (barras %).
5. **Ranking de vendedores** + **mapa de supervisión** (preview, no herramienta de check-in).

Datos: reutiliza `fetchFieldDashboardStats` (sin tablas nuevas).

### Verificación (admin)

- KPIs coherentes con muestra real (p. ej. 1 hoy, 2 en 7 días, 100% GPS 162/162).
- Feed muestra visitas creadas/editadas.
- Mapa preview con check-ins; enlace «Ampliar mapa».

### Archivos principales

| Archivo | Rol |
|---------|-----|
| `app/logistica/page.tsx` | Dashboard de monitoreo |
| `components/logistica/MonitorKpiStrip.tsx` | Franja de KPIs |
| `components/logistica/MonitorAlerts.tsx` | Bloque Atención |

---

## 6. Inventario de archivos tocados / nuevos (campo)

### Modificados

- `app/logistica/page.tsx`
- `app/logistica/mapa/page.tsx`
- `app/logistica/visitas/page.tsx`
- `app/logistica/establecimientos/page.tsx` (ajustes de campo previos)
- `components/logistica/FieldMapBoard.tsx`
- `components/logistica/LogisticsShell.tsx` / `LogisticsLoginForm.tsx` (shell)
- `lib/logistics/customers.ts`
- `lib/logistics/field-read.ts`
- `.cursor/memory/features.md`
- `.cursor/memory/decisions.md`

### Nuevos

- `components/logistica/FieldMapCanvas.tsx`
- `components/logistica/FieldMapFilters.tsx`
- `components/logistica/FieldMapPointSheet.tsx`
- `components/logistica/FieldVisitForm.tsx`
- `components/logistica/MonitorAlerts.tsx`
- `components/logistica/MonitorKpiStrip.tsx`
- `lib/logistics/geocode.ts`
- `lib/logistics/map-geo.ts`
- `app/api/logistica/geocode/route.ts` (si aún no estaba versionado)

---

## 7. Qué queda pendiente

| Prioridad | Ítem |
|-----------|------|
| Alta | **Fase 2** — designar rutas comerciales a vendedores |
| Alta | **Fase 3** — asignar cartera de establecimientos |
| Media | **Fase 4** — separar check-in a flujo vendor/móvil; hub solo revisa |
| Media | Activar `/logistica/reportes` (hoy Coming Soon) |
| Baja | **Fase 5** — repartidores / entregas |
| Tech | Hydration warning en `LogisticsShell` (preexistente / tema) |

---

## 8. Conclusión

El módulo `/logistica` ya permite:

- **Ver** el territorio (mapa + cobertura GPS completa).
- **Registrar y editar** visitas de campo con GPS.
- **Monitorear** la operación desde el home (KPIs, alertas, feed, ranking).

El siguiente paso de producto acordado es la **Fase 2: designación de rutas**.
