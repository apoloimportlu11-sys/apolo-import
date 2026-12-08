# Apolo Vendedor

Aplicación Android del vendedor. Es independiente del panel Next.js en `Apolos/`. Usa el mismo proyecto Supabase cuando se conecte; esta primera versión no inicia sesión ni lee tablas.

## Decisiones

- Vite + React + TypeScript, no un envoltorio de Next.
- Capacitor solo para el proyecto Android (`com.apolo.vendedor`).
- Tailwind 4 con tokens de claro y oscuro. La preferencia queda en `localStorage` (`apolo-vendedor-theme`).
- Login real con Supabase Auth (email/password). Solo roles `vendor`, `supervisor` o `admin`.
- Clientes / mapa / ficha: `customer_assignments` + locales que el vendedor da de alta.
- Alta en calle `/clientes/nuevo`: nombre, dirección, GPS y **dos fotos** (fachada + referencia) → RPC `crm_create_my_establishment` + `customer_locations` + Storage `customer-photos`.
- Visitas: solo paradas de la ruta de hoy (`field_routes` / `field_route_stops`), no inventa pendientes con toda la cartera.
- Mapa: polígono de `coverage_zones` asignadas + pines solo de cartera/ruta (zona ≠ locales del área).
- Opt-in «Compartir ubicación» en inicio: emite `gps_pings` (foreground, throttled) para la traza en logística.
- Pedidos: `/pedidos/nuevo` persiste `orders` + `order_lines` (marcador `[movil_campo]`); hub `/logistica` muestra feed para alistar.
- `@capacitor-community/sqlite` está instalado y referenciado. No abre base ni sincroniza.
- No hay GPS en segundo plano.

## Comandos

Desde `mobile/`:

```bash
npm install
npm run dev
npm run typecheck
npm run build
npx cap sync android
```

El navegador de desarrollo queda en `http://127.0.0.1:5173`.

La web administrativa no cambia. Desde `Apolos`:

```bash
npm run dev
```

Copia `.env.example` a `.env` y pon la misma URL/clave anónima (o publishable) que la web. No pongas la service role.

```bash
cp .env.example .env
```

Arranca `npm run dev`, entra en `/login` con la cuenta del vendedor del piloto y abre **Clientes**: deben verse los 3 asignados.
