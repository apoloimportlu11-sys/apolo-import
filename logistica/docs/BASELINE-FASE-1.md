# Baseline pre–Fase 1 (`/logistica`)

Fecha: 2026-12-04  
Commit: `db014b5b0f40337fe0f0901b0e1187345c3c8231`  
Rama de referencia: `baseline/pre-logistica-fase-1`  
Rama de trabajo: `main`

## Decisiones aprobadas

1. `/admin/logistica` permanece como operaciones de almacén, pedidos, picking, transferencias y entregas.
2. `/logistica` es la plataforma de campo (supervisión, vendedores, establecimientos, visitas, GPS, rutas comerciales, productividad).
3. Roles: `admin`, `supervisor`, `vendor` con permisos diferenciados.

## Restricciones de la Fase 1

- Sin migraciones SQL.
- Sin tocar `006_seller_rls.sql` ni la app móvil.
- Sin modificar `lib/admin-permissions.ts`.
- Misma autenticación Supabase.
- No alterar el funcionamiento de la tienda ni de `/admin`.

## Cómo volver a este punto

```bash
git checkout baseline/pre-logistica-fase-1
```

O comparar:

```bash
git diff baseline/pre-logistica-fase-1
```
