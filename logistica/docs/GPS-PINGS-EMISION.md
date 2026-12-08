# GPS pings — emisión (cimiento G0)

**SQL:** `logistica/sql/020_gps_pings.sql`  
**UI de traza:** Sprint 02 (G1/G2). Este doc es el contrato para el móvil.

## Quién escribe

- Solo el **propio usuario** (`user_id = auth.uid()`).
- Fuentes: `foreground` | `background` | `manual`.
- Opt-in de ubicación; no tracking 24/7 sin consentimiento.

## Payload mínimo

```json
{
  "user_id": "<auth.uid()>",
  "lat": -12.0686,
  "lng": -75.2103,
  "accuracy_m": 12.5,
  "recorded_at": "2026-12-08T16:00:00Z",
  "source": "foreground",
  "battery_pct": 80
}
```

Insert en `gps_pings`. El trigger actualiza `gps_last_positions` si el ping es más reciente.

## Quién lee

| Rol | `gps_pings` / `gps_last_positions` |
|---|---|
| Admin | Todos |
| Supervisor | Propio + equipo (`staff_supervises_user`) |
| Vendor | Solo propios |

## Retención

`select public.gps_pings_purge_older_than(60);` — solo admin / service_role.

## Cliente móvil (G1)

- Toggle en inicio: «Compartir ubicación» (`localStorage` `apolo-vendedor-tracking`).
- Solo con GPS `on` y sesión autenticada.
- Throttle: ≥45s o ≥35 m de movimiento.
- Fuente: `foreground`.

## Mapa logística (G2)

- Capa «Traza»: polilíneas de `gps_pings` del día + pins de `gps_last_positions`.

## Fuera de alcance ahora

- Emisión background Capacitor 24/7
- Background continuo sin opt-in
