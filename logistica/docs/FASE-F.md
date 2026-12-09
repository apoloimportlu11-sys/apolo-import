# Fase F — Visitas operativas

## F.1 (este pase) — web

**Estado live (2026-12-08):** checklist `018` **12/12 ok**.

**SQL**
1. `logistica/sql/018a_visit_ops_schema.sql` — columnas checkout/validación + `visit_evidences`
2. `logistica/sql/018b_visit_evidences_storage.sql` — bucket privado `visit-evidences`
3. Checklist: `018_visit_ops_checklist.sql`

**App**
- Checkout GPS en `/logistica/visitas`
- Validación aprobar/rechazar (admin/supervisor; RLS + trigger)
- Evidencias foto (máx. 5, 5 MB, signed URLs)
- Lib: `lib/logistics/visit-ops.ts`

**F.2 / M2 (2026-12-09):** móvil crea visita con check-in GPS, checkout al cerrar, evidencias foto, historial real en `/historial` y visitas de hoy en `/visitas`. Lib: `mobile/src/services/visits.ts`.

## Cómo aplicar

1. Pausar `npm run dev` si hay deadlock.  
2. Ejecutar `018a` → `018b`.  
3. Checklist → pegar CSV (todo `true`).  
4. Reiniciar dev y probar en `/logistica/visitas`.

## Smoke

- Vendor: registra visita → checkout → sube foto.  
- Supervisor del equipo: ve la visita → aprueba/rechaza.  
- Vendor no puede cambiar `validation_status`.  
