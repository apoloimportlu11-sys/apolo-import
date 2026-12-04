# Fase 1 — Cascarón `/logistica`

Baseline: `baseline/pre-logistica-fase-1` (`db014b5`).

## Entregado

- Ruta `/logistica` con layout, login y dashboard propios.
- Stubs: visitas, establecimientos, mapa, rutas, vendedores, reportes.
- Puerta en `proxy.ts` con matriz `lib/logistics-access.ts`.
- Roles: `admin`, `supervisor`, `vendor`.
- Chrome de tienda oculto en `/logistica`.
- Auth compartida (Supabase). Callback respeta `next` de campo sin cambiar el aterrizaje admin por defecto.
- Sin SQL. Sin cambios en `admin-permissions.ts` ni en la app móvil.

## Cómo probar

1. Abrir `/logistica/login`.
2. Entrar con un usuario `admin`, `supervisor` o `vendor`.
3. Confirmar navegación del cascarón.
4. Confirmar que `/` y `/admin` siguen operativos.
