# Sprint 03 — Cierre 100% logística de campo + luego H

**Fecha:** 2026-12-09  
**Base:** ~68–72 % (corte mañana del mismo día)  
**Fase C (equipos/supervisor):** pausada — no cuenta.  
**Fase H (reparto):** abierta tras marcar logística de campo al **100 %**.

Relacionado: [ARQUITECTURA-FUNCIONAL.md](./ARQUITECTURA-FUNCIONAL.md), [SPRINT-02-MOVIL-CAMPO.md](./SPRINT-02-MOVIL-CAMPO.md), [FASE-H-REPARTO.md](./FASE-H-REPARTO.md), DEC-014.

---

## DoD del 100 % (logística de campo)

- [x] Hub web = designación + monitoreo (sin alta de visitas de calle).
- [x] Reportes I: productividad + outcomes + cobertura/cumplimiento.
- [x] Evidencias móvil con reintento confiable.
- [x] Cola offline IndexedDB (visitas + fotos) + flush al reconectar.
- [x] Checklist piloto dispositivo documentado (validación humana en teléfono).

---

## Board y %

| ID | Tarea | Estado | % tras cerrar |
|---|---|---|---|
| S0 | Doc sprint | HECHO | ~70 % |
| T1 | L1 hub solo monitoreo | HECHO | ~75 % |
| T2 | Reportes I | HECHO | ~79 % |
| T3 | Evidencias retry | HECHO | ~83 % |
| T4 | Offline IndexedDB | HECHO | ~89 % |
| T5 | Piloto checklist | HECHO (código+checklist; validación humana pendiente) | **100 %** logística (alcance sprint) |
| H | App repartidores | HECHO (web + fork `mobile-reparto/` + POD 021) | H ~90 % |

```text
LOGÍSTICA CAMPO: 100 % (DoD sprint) + post-cierre presencia/auditoría
SIGUIENTE: validar checklist piloto en teléfono + SQL 020 en Supabase
```

---

## Post-cierre (mismo día) — auditoría, presencia, selfie

Trabajo acordado tras el 100 % del DoD original. Doc de contrato: [VISIT-PRESENCE.md](./VISIT-PRESENCE.md). SQL: `020_visit_presence_selfie.sql`.

| ID | Tarea | Estado |
|---|---|---|
| A | Ver ficha → `/logistica/visitas/[id]` (auditoría) | HECHO |
| B | Evidencias: lightbox, «sin fotos», badge &lt;3 | HECHO |
| C | Reportes Recharts + filtros fecha/vendedor/zona | HECHO |
| D | Badges En radio / Fuera / Sin verificación (100 m) | HECHO |
| E | Selfie check-in móvil + geocerca + override | HECHO (código; aplicar SQL 020) |

### Móvil (cierra el control de campo)

- [x] Mapa: CTA **Registrar** → visita del pin.
- [x] Geocerca ~100 m: no guarda si está lejos salvo «Registrar sin verificación».
- [x] Selfie de check-in obligatoria.
- [x] Ruta de hoy / clientes → mapa (no editar por defecto).
- [x] Navegar in-app OSRM (ruta más corta + ETA).

### Pendiente humano

- [ ] Ejecutar `logistica/sql/020_visit_presence_selfie.sql` en Supabase (si aún no).
- [ ] Checklist piloto abajo en teléfono físico.

---

## Tareas (detalle)

### S0 — Documento — HECHO
Deps: ninguna.

### T1 — L1 hub solo monitoreo — HECHO
- `/logistica/visitas`: solo supervisión (checkout/validar/ver evidencias); sin create/edit de calle.
- Mapa: CTA «Ver visitas» (no «Registrar visita»).
- Nav: Equipos oculto (Fase C pausada; ruta `/logistica/equipos` sigue existiendo).

### T2 — Reportes I — HECHO (ampliado post-cierre C)
- `lib/logistics/field-reports.ts` + `/logistica/reportes`: KPIs, outcomes, **Recharts** (vendedor/zona/día, validación, GPS presencia, fotos) + filtros.

### T3 — Evidencias retry — HECHO
- `uploadFieldVisitEvidence` con backoff + `RetryableSyncError`.
- `uploadVisitEvidencesWithRetry` para no duplicar visita.

### T4 — Offline cola — HECHO
- `mobile/src/services/offlineQueue.ts` (IndexedDB).
- VisitForm encola sin red; AppShell hace flush en `online`/`focus`.

### T5 — Piloto — checklist listo
Script: `node --env-file=.env.local scripts/diagnose-today-route.mjs`

### H — Reparto — HECHO (puente)
- Web: crear ruta, asignar repartidor, iniciar.
- Móvil: `/reparto` marcar entregado/parcial/fallido.
- Doc: `FASE-H-REPARTO.md`.

---

## Checklist piloto (T5) — marcar en teléfono

| # | Paso | OK/FAIL |
|---|---|---|
| 1 | Login vendedor en móvil | |
| 2 | Ruta de hoy = cartera ∩ polígono | |
| 3 | Navegar in-app (polilínea + ETA) | |
| 4 | Mapa → Registrar visita del pin | |
| 5 | Registrar cerca (&lt;100 m) + selfie + fotos | |
| 6 | Intentar lejos → bloqueo; override «sin verificación» | |
| 7 | Admin: Ver ficha auditoría + aprobar/rechazar | |
| 8 | Modo avión → cola → sync al reconectar | |
| 9 | Hub sin alta de visitas de calle; reportes con charts | |

---

## Notas de avance

- **S0–T5 + H:** DoD sprint cerrado en código (2026-12-09).
- **Post-cierre A–E:** auditoría web, reportes Recharts, presencia 100 m, selfie, registrar desde mapa (commit `9134b4b`).
- **Pendiente:** SQL 020 en Supabase + checklist piloto en teléfono.
