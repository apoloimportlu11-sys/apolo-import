# Apolo Repartidor

Aplicación Android del repartidor. Fork de `mobile/` (Apolo Vendedor) **sin modificar** ese proyecto.

Stack: Vite + React + TypeScript + Capacitor (`com.apolo.repartidor`).

## Qué hace

- Login solo roles `repartidor` (+ `admin`/`supervisor` para QA).
- Ruta del día desde `delivery_routes` / `route_stops` asignada en `/logistica/reparto`.
- Por parada: productos del pedido, entrega o rebote, cobranza (efectivo / transferencia / IAP / ninguno), destinatario y fotos POD.
- Geocerca ~120 m: solo se puede confirmar al llegar al local. Cierre llama a `VITE_LOGISTICA_API_URL` → descuenta stock en inventario.
- Mapa y navegación a paradas con GPS.

## Prerrequisitos SQL

En Supabase SQL Editor, en orden:

1. `logistica/sql/021_delivery_pod.sql`
2. `logistica/sql/021b_delivery_evidences_storage.sql`
3. Checklist: `logistica/sql/021_delivery_pod_checklist.sql`

## Comandos

Desde `mobile-reparto/`:

```bash
cp .env.example .env
# misma VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY que la web

npm install
npm run dev
npm run typecheck
npm run build
npx cap sync android
```

Dev server: `http://127.0.0.1:5174` (puerto distinto al vendedor).

La app del vendedor sigue en `mobile/` (puerto 5173).
