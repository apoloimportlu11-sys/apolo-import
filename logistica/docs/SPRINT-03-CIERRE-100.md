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
| H | App repartidores | HECHO (web armar/iniciar + móvil `/reparto`) | H ~65–70 % |

```text
LOGÍSTICA CAMPO: 100 % (DoD sprint)
SIGUIENTE: validar checklist piloto en teléfono físico
```

---

## Tareas (detalle)

### S0 — Documento — HECHO
Deps: ninguna.

### T1 — L1 hub solo monitoreo — HECHO
- `/logistica/visitas`: solo supervisión (checkout/validar/ver evidencias); sin create/edit de calle.
- Mapa: CTA «Ver visitas» (no «Registrar visita»).
- Nav: Equipos oculto (Fase C pausada; ruta `/logistica/equipos` sigue existiendo).

### T2 — Reportes I — HECHO
- `lib/logistics/field-reports.ts` + `/logistica/reportes` con KPIs hoy, outcomes, GPS %, productividad.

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
| 3 | Navegar in-app (polilínea) | |
| 4 | Registrar visita + checkout | |
| 5 | Subir evidencia (online) | |
| 6 | Modo avión → visita en cola → sync al reconectar | |
| 7 | Hub ve visita sin botón «Nueva visita» de calle | |

---

## Notas de avance

- **S0:** documento creado. % ~70 %.
- **T1:** L1 aplicado. % ~75 %.
- **T2:** reportes ampliados. % ~79 %.
- **T3:** evidencias con retry. % ~83 %.
- **T4:** cola IndexedDB + flush. % ~89 %.
- **T5:** checklist + código listo → **100 % logística de campo** (validación física pendiente del usuario).
- **H:** web + móvil reparto sobre `delivery_routes`. % H ~65–70 %.
