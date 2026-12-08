# Sprint 01 — Zonas de cobertura + cimiento de traza

**Método:** Scrum  
**Duración sugerida:** 1–2 semanas  
**Fechas:** a confirmar (arranque post DEC-014)  
**Sprint Goal:** Que admin/supervisor pueda **dibujar y asignar una zona geográfica** sin que eso abra la cartera de establecimientos al vendedor, y dejar el **cimiento técnico** para el recorrido GPS en vivo.

**Referencias:** `VISION-MONITOREO-VS-CAMPO.md`, DEC-014, Fases A/C/F.1 hechas.

---

## 1. Hecho (fuera de este sprint — ya entregado)

| Ítem | Evidencia |
|---|---|
| RLS vendor/cartera (`006`/`008`) | Fase A |
| Equipos + supervisor scoped | Fase C (`016`/`017`) |
| Visitas web: checkout, evidencias, validación | Fase F.1 (`018`) |
| Mapa de locales / rutas comerciales básicas | `/logistica/mapa`, `/logistica/rutas` |
| Móvil: login + lectura cartera | `mobile/` (parcial) |

---

## 2. Sprint Goal (una frase)

> **Admin dibuja la zona “Tambo”, la asigna a un vendedor, y el vendedor sigue sin ver todos los locales de esa zona — solo los asignados.**

---

## 3. Product Backlog (prioridad)

### P0 — Este sprint

| ID | Historia | Como… | Quiero… | Para… | Est. |
|---|---|---|---|---|---|
| **Z1** | Modelo de zona | sistema | tablas `coverage_zones` (polígono GeoJSON/PostGIS o latlng[]) + asignación a user/equipo | persistir cobertura ≠ cartera | M |
| **Z2** | RLS zonas | admin/supervisor/vendor | reglas: admin global; supervisor por equipo; vendor solo lectura de **su** zona asignada (no customers por zona) | no filtrar cartera por `customers.zone` | S |
| **Z3** | UI dibujar zona | admin/supervisor | dibujar polígono en mapa y guardarlo | designar calles/área a cubrir | L |
| **Z4** | Asignar zona | admin/supervisor | asignar zona a vendedor (o equipo) | saber qué cobertura le toca | S |
| **Z5** | Ver zona en mapa logística | supervisor/admin | ver polígono + vendedores/equipo en `/logistica/mapa` (capa) | monitorear cobertura | M |
| **Z6** | Móvil: mostrar zona, no locales de zona | vendedor | ver polígono de mi zona en mapa y **solo** establecimientos de cartera/ruta | no listar todos los del Tambo | M |
| **G0** | Cimiento GPS | sistema | tabla `gps_pings` + RLS (admin/supervisor equipo / propio) + doc de emisión | preparar sprint 02 de traza | S |

### P1 — Siguiente sprint (Sprint 02 — Traza en vivo)

| ID | Historia | Notas |
|---|---|---|
| **G1** | Móvil emite pings en jornada | foreground + opt-in |
| **G2** | Mapa logística: polilínea + posición actual | no solo pins de visita |
| **G3** | “Ver seguimiento” = misma capa del mapa vivo | done: `/mapa?vendedor=` + panel señal + fit traza |
| **M1** | Pedidos desde móvil (persistencia `orders`) | ver orden activo en `SPRINT-02-MOVIL-CAMPO.md` |
| **M2** | Sync visitas F.1 en móvil | después del bloque móvil 1–3 |

### Plan móvil activo (2026-12-08)

Ver **[SPRINT-02-MOVIL-CAMPO.md](./SPRINT-02-MOVIL-CAMPO.md)** — orden: (1) alta + fotos **hecho** → (2) pedido + aviso → (3) cartera de zona.

### P2 — Después

| ID | Historia |
|---|---|
| **L1** | Reorientar `/logistica` a solo monitoreo (quitar/ocultar operación de calle) |
| **M3** | Alta de establecimiento desde móvil | **Adelantada** al paso 1 del plan móvil activo |
| **R1** | Reparto / repartidores | **Fuera de alcance** hasta OK explícito |

---

## 4. Sprint Backlog (tareas técnicas Sprint 01)

### Linear
Proyecto: [Apolo Import — Sprint 01 Zonas](https://linear.app/whoamicode/project/apolo-import-sprint-01-zonas-85f52258e228)  
Issues: WHO-12…WHO-18 (Z1–Z6 + G0).

### To Do

- [x] **Z1.1 / Z2.1** SQL `019_coverage_zones.sql` + checklist live 6/6  
- [x] **Z2 verify** checklist OK; helpers/RLS sin tocar cartera por polígono  
- [x] **Z3.1** `/logistica/zonas` + `CoverageZoneDrawMap` (click-to-draw)  
- [x] **Z4.1** Asignación zona → vendedor en la misma UI  
- [x] **Z5.1** Capa polígono en `FieldMapCanvas` / mapa vivo (toggle Cobertura)  
- [x] **Z6.1** Móvil: capa zona + cartera solo assignments (`coverageZones.ts`, MapPage)  
- [x] **G0.1** SQL `020_gps_pings.sql` + checklist live 6/6 + `GPS-PINGS-EMISION.md`  
- [x] **DOC** Sprint/README/memory actualizados  

### In Progress

_(sprint P0 cerrado técnicamente; falta demo DoD con zona Tambo dibujada)_

### Done (criterio por historia)

Ver §5.

---

## 5. Definition of Done (DoD)

Una historia está **Done** cuando:

1. SQL aplicado en Supabase (si aplica) + checklist OK.  
2. RLS verificado: vendor **no** obtiene customers solo por estar dentro del polígono.  
3. UI usable en desktop (zonas) y smoke móvil (ver zona / no ver locales ajenos).  
4. Sin secretos en docs; memory/CHANGELOG-equivalente actualizado.  
5. No se toca `lib/admin-permissions.ts` sin OK explícito.  
6. Reparto no se implementa.

### DoD del Sprint Goal

- [ ] Existe al menos 1 zona dibujada (ej. Tambo) asignada a 1 vendor de prueba.  
- [x] Ese vendor en móvil/web campo **no** lista todos los customers de la zona (código: solo assignments).  
- [x] Admin/supervisor ven el polígono en el mapa de logística (`/logistica/mapa` + `/zonas`).  
- [x] Existe tabla `gps_pings` lista para Sprint 02 (aunque aún no haya traza en UI).

---

## 6. Fuera de sprint (explicitamente)

- Reparto / `delivery_routes` en `/logistica`  
- GPS background 24/7 sin consentimiento  
- Reescritura total del diseño visual  
- Sync offline SQLite completo  
- Validación de visita desde móvil (puede ir en Sprint 02 con M2)

---

## 7. Riesgos y dependencias

| Riesgo | Mitigación |
|---|---|
| Deadlocks SQL con `npm run dev` | Aplicar migraciones con dev pausado; SQL partido |
| Leaflet.draw / plugin pesado | Empezar con GeoJSON editable simple; evaluar plugin después |
| PostGIS no disponible en proyecto | Guardar polígono como GeoJSON `jsonb` + validación app (sin PostGIS obligatorio en S01) |
| Confundir zona con cartera en UI | Copy explícito: “Cobertura ≠ establecimientos asignados” |

---

## 8. Ceremonias sugeridas

| Evento | Cuándo |
|---|---|
| Planning | Hoy — aprobar este doc |
| Daily | 5–10 min: Z1→Z6 bloqueos |
| Review | Demo: dibujar Tambo → asignar → vendor no ve locales ajenos |
| Retro | 15 min post-review |

---

## 9. Board rápido (estado inicial)

```text
ACTIVO MÓVIL      |  DESPUÉS        |  DONE
3 Cartera zona    |  M2 L1 R1       |  A, C, F.1, Z1–Z6, G0–G3, M3, M1
```

---

## 10. Pregunta de commitment

¿Confirmamos Sprint 01 con este Goal (zonas + cimiento GPS) antes de escribir código?
