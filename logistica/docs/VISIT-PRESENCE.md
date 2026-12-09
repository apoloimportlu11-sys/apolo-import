# Presencia GPS en visitas

Contrato web + móvil. Umbral: **100 m** (`PRESENCE_RADIUS_METERS`).

## Estados

| Código | Label | Regla |
|---|---|---|
| `en_radio` | En radio | Check-in y local con GPS; distancia ≤ 100 m |
| `fuera_de_radio` | Fuera de radio | Ambos GPS; distancia > 100 m |
| `sin_verificacion` | Sin verificación | Sin GPS, o vendedor marcó «Registrar sin verificación» (`presence_override` / tag `[sin_verificacion]` en notes) |

## Validación humana (aparte)

`pendiente` | `aprobada` | `rechazada` — no se mezclan con presencia.

## UI web

- Lista `/logistica/visitas` y auditoría `/logistica/visitas/[id]`: badge de presencia + metros + selfie.
- Reportes: GPS verificado / Fuera de radio / Sin verificación.

## Móvil

- Mapa: CTA **Registrar** → `/visitas/nueva?cliente=`.
- Bloqueo si fuera de radio (salvo override).
- Selfie de check-in obligatoria.
- SQL: `logistica/sql/020_visit_presence_selfie.sql`.
