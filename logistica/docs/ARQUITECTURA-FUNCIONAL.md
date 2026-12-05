# Apolo Logística — Arquitectura funcional y plan técnico

**Fecha:** 2026-12-04  
**Alcance:** plataforma `/logistica` + reutilización de Supabase/admin/móvil  
**Estado:** documento de diseño. **Sin migraciones aplicadas ni cambios funcionales en esta etapa.**

---

## 1. Resumen ejecutivo

Apolo ya tiene tres superficies sobre **un solo** Next.js, **un** Supabase y **una** Auth:

| Superficie | Ruta / carpeta | Rol actual |
|---|---|---|
| Tienda pública | `/` | Marketing y cotizaciones |
| Administración / almacén | `/admin`, `/admin/logistica` | Catálogo, inventario, pedidos, picking, **rutas de entrega** |
| Campo comercial | `/logistica` | Supervisión, cartera, visitas, mapa (lectura) |
| App móvil vendedor | `Apolos/mobile` (Capacitor) | Login + cartera; visitas aún sin sync |

La decisión de producto ya aprobada se mantiene:

- `/admin/logistica` = operaciones de **almacén y entrega**.
- `/logistica` = operaciones de **campo comercial** (y, más adelante, vistas de monitoreo/reparto con permisos propios).

Este documento define cómo convertir `/logistica` en un **sistema escalable** sin duplicar Auth, sin otro repo y sin mezclar rutas comerciales con rutas de entrega.

---

## 2. Auditoría del estado actual

### 2.1 Infraestructura

- Monolito Next.js en `Apolos/` desplegado en Vercel (`apolo-import`).
- Gate de rutas: `proxy.ts` protege `/admin` y `/logistica`.
- Auth: Supabase Auth + fila en `public.users` (`id` = `auth.users.id`).
- Matriz de admin: `lib/admin-permissions.ts` (**no modificar sin aprobación explícita**).
- Matriz de campo: `lib/logistics-access.ts` (admin / supervisor / vendor).
- App móvil: Vite + Capacitor, mismo proyecto Supabase (anon key); **sin service_role**.

### 2.2 Tablas y relaciones existentes (repositorio)

```
users (id ↔ Auth)
  ↑
customers.default_seller_id ──► users
customer_assignments (customer_id, seller_user_id)
customer_locations (customer_id, lat/lng)
sales_visits (customer_id, seller_user_id, location_id, checkin_*, outcome)

orders (seller_user_id, customer_id, warehouse_id, status…)
  ├─ order_lines
  └─ order_status_history

warehouses / warehouse_stock / pick_lists / stock_transfers

delivery_routes (driver_user_id, warehouse_id)   ← ENTREGA
  └─ route_stops (order_id obligatorio)          ← ENTREGA
```

**Hecho clave:** `delivery_routes` / `route_stops` exigen `order_id` y sirven al **repartidor**.  
**No pueden** modelar rutas comerciales de visitas. Por eso se justifica `field_routes` / `field_route_stops` (ver §5).

### 2.3 Columnas relevantes hoy

| Entidad | Lo que hay | Lo que falta para el objetivo |
|---|---|---|
| `users` | name, email, role, is_active | DNI, teléfono, código interno, datos laborales, supervisor/equipo, activación |
| `customers` | CRM + document_id, address, zone, default_seller_id, workbooks | Nada crítico de más; es el “establecimiento” |
| `customer_assignments` | cartera vendedor↔cliente | Vigencia, zona, equipo; hoy 0 filas en snapshot |
| `sales_visits` | un punto de check-in + outcome | checkout, validación, evidencia, vínculo a ruta de campo |
| `orders` + delivery | flujo almacén/entrega | Ya cubre reparto; no reimplementar en tablas nuevas sin puente |
| GPS en vivo | no existe | historial, última posición, retención, permisos |
| Equipos / supervisión | no existe | relación supervisor→vendedores |
| Activación de cuentas | alta manual / OAuth a `cliente` | códigos de un solo uso, temporales, server-side |

### 2.4 RLS (según SQL del repo — verificar en vivo)

| Tabla | Estado documentado |
|---|---|
| `customer_locations`, `customer_assignments`, `sales_visits` | Políticas CRM en `002`; endurecimiento vendedor en `006` (**escrito, no aplicado**) |
| `orders` / líneas / historial / picking | Políticas staff; `006` las acota por cartera |
| `delivery_routes` / `route_stops` | Manager o `driver_user_id` |
| `customers`, `users` | **Sin políticas definidas en el repositorio** — riesgo: lectura amplia o bloqueo al cerrar mal |

**Bloqueo de seguridad previo a producción de campo:** introspección live de `pg_policies` sobre `customers` y `users`.

### 2.5 Qué ya funciona en `/logistica` (Fases 1–2 + plantilla)

- Cascarón con identidad visual (plantilla navy/rojo), login compartido, proxy.
- Lectura real: establecimientos (`customers` + geo), visitas (`sales_visits`), mapa (solo coords válidas), KPIs derivados.
- **Mapa OSM (Leaflet):** `/logistica/mapa` + dashboard; capa check-ins; escritura GPS vía `upsertCustomerLocation` (clic / coords / geolocalización).
- Estados vacíos honestos (sin datos inventados).
- Stubs: vendedores, rutas, reportes (UI pendiente de datos/operación).

### 2.6 Qué falta (gap funcional)

1. **Personal completo** (DNI, códigos, activación, equipos, desactivación segura).  
2. **Relación supervisor ↔ equipo** respaldada en esquema (hoy el supervisor = casi admin en RLS CRM).  
3. **Rutas comerciales** (planificación ≠ entrega).  
4. **Escritura de visitas** desde `/logistica` y sync móvil (hoy alta en admin; móvil local-only).  
5. **Validación** de visitas por supervisor.  
6. **Evidencias** (fotos/archivos en Storage + metadatos).  
7. **GPS** (pings, última ubicación, historial, retención).  
8. **Reparto en la superficie de campo** (hoy en `/admin/logistica/rutas`).  
9. **Reportes** de productividad real (hoy KPIs parciales de lectura).  
10. **RLS scoped** por equipo (no solo por rol genérico).  
11. **Aplicar/verificar `006`** y cerrar `customers`/`users` con evidencia.

### 2.7 App móvil (`Apolos/mobile`)

| Capacidad | Estado |
|---|---|
| Login Auth + perfil `users` | Sí |
| Cartera (`assignments` + `default_seller_id` + locations) | Lectura sí |
| Registrar visita en Supabase | **No** (mensaje explícito: no sync) |
| Pedidos | UI; sin persistencia de campo completa |
| GPS background | **No** |
| SQLite offline | Dependencia presente; **sin sync** |

Conexión futura: mismos roles y mismas tablas; escrituras vía cliente autenticado + RLS; operaciones privilegiadas (activación) **solo** en Route Handlers / Edge con service role.

---

## 3. Principios de diseño

1. **Una Auth, un `users.id`.** No segundo login.  
2. **DNI ≠ contraseña.** Identidad laboral; Auth usa email/password o magic link tras activación.  
3. **Service role solo en servidor.** Nunca en web pública, nunca en APK.  
4. **RLS es la frontera.** UI oculta botones; la base niega el resto.  
5. **No mezclar dominios:**  
   - Comercial: cartera, `field_routes`, visitas.  
   - Entrega: `orders` → picking → `delivery_routes`.  
6. **Reutilizar antes de crear.** Establecimiento = `customers`. Entrega = tablas actuales.  
7. **Preservar** `/`, `/admin`, `/admin/logistica`, móvil.  
8. **No inventar datos.** Vacío = estado vacío.  
9. **Supervisor scoped.** Hoy “supervisor ≈ admin CRM”; el modelo nuevo debe acotar por equipo.  
10. **Cambios a `admin-permissions.ts`:** solo con justificación y OK explícito.

---

## 4. Arquitectura de permisos (objetivo)

| Rol | `/logistica` | Alcance de datos |
|---|---|---|
| `admin` | Global | Todo |
| `supervisor` | Campo + equipo | Solo miembros de sus equipos y sus carteras/visitas/rutas |
| `vendor` | Campo operativo | Solo su cartera, visitas, rutas asignadas, su GPS |
| `repartidor` | Módulo de entrega (fase posterior) | Solo `delivery_routes` / stops donde es `driver_user_id` |
| `almacen` / `editor` / `cliente` | Sin acceso a `/logistica` (salvo decisión futura) | Sin cambio |

**Nota:** incluir `repartidor` en `lib/logistics-access.ts` será un cambio acotado de la matriz de **campo**, no de `admin-permissions.ts`. Si hace falta que entre a alguna ruta `/admin`, eso sí requiere aprobación sobre `admin-permissions.ts`.

---

## 5. Modelo de datos propuesto

### 5.1 Reutilizar (sin duplicar)

| Tabla | Uso en el sistema |
|---|---|
| `users` | Identidad Auth + rol |
| `customers` | Establecimientos |
| `customer_locations` | Coordenadas de locales |
| `customer_assignments` | Cartera vendedor |
| `sales_visits` | Visitas (extendida) |
| `orders` + líneas + historial | Pedidos comerciales/operativos |
| `warehouses`, picking, transfers | Almacén (sigue en `/admin/logistica`) |
| `delivery_routes`, `route_stops` | **Solo entrega** |
| Storage (`media` / bucket nuevo) | Evidencias |

### 5.2 Extensiones justificadas sobre tablas existentes

**A. `public.users` (perfil de personal)** — columnas nuevas, sin segunda tabla de login:

- `document_id` (DNI, único cuando no null)  
- `phone`  
- `employee_code` (código interno único)  
- `job_title`, `hire_date`, `notes`  
- `must_change_password` (bool)  
- `deactivated_at`, `deactivated_by`  

*Alternativa aceptable:* `staff_profiles (user_id PK → users)` si se prefiere no ensanchar `users`. Recomendación: **extender `users`** para mantener el patrón actual del panel de usuarios, con migración cuidadosa y RLS.

**B. `sales_visits` (ciclo de visita completo)**

- `checkout_at`, `checkout_lat`, `checkout_lng`  
- `arrived_at` (si se distingue de `visited_at`)  
- `validation_status` (`pendiente` \| `aprobada` \| `rechazada`)  
- `validated_by`, `validated_at`, `validation_notes`  
- `field_route_stop_id` (FK nullable → `field_route_stops`)  
- `evidence_count` (derivado o contador)

### 5.3 Tablas nuevas — con justificación

#### 1) `staff_teams` + `staff_team_members`

**Por qué:** no existe relación supervisor→vendedores. Sin esto, el supervisor no puede acotarse en RLS.

- `staff_teams`: id, name, zone, is_active, created_by  
- `staff_team_members`: team_id, user_id, member_role (`supervisor` \| `vendor` \| `repartidor`), is_primary, unique(team_id, user_id)

#### 2) `account_activation_tokens`

**Por qué:** activación segura sin exponer service role ni usar DNI como secreto.

- id, user_id, token_hash, expires_at, used_at, created_by, created_at  
- Token en claro **solo** se muestra una vez al creador (admin/supervisor autorizado) vía respuesta de API.  
- En BD solo hash. Un solo uso. Expiración corta (p. ej. 24–72 h).  
- Flujo: Route Handler verifica hash → invita a set password / link Auth → marca `used_at`.

#### 3) `field_routes` + `field_route_stops`

**Por qué:** rutas comerciales de visitas **no** pueden usar `delivery_routes` (exige `order_id` y es de entrega).

- `field_routes`: id, code, route_date, seller_user_id, team_id, status (`planificada` \| `en_curso` \| `cerrada` \| `cancelada`), objective_visits, notes, created_by  
- `field_route_stops`: id, route_id, customer_id, location_id, sequence, status (`pendiente` \| `visitado` \| `omitido` \| `fallido`), planned_at, completed_visit_id → sales_visits

#### 4) `gps_pings`

**Por qué:** el check-in de visita es un punto; el monitoreo necesita serie temporal.

- id, user_id, lat, lng, accuracy_m, recorded_at, source (`foreground` \| `background` \| `manual`), battery_pct nullable  
- Índices: (user_id, recorded_at desc)  
- **Retención:** job/cron o función que borra pings > N días (p. ej. 30–90).  
- RLS: admin global; supervisor solo equipo; usuario solo sus pings.  
- Vista o tabla `gps_last_positions` (materializada / upsert) para mapa en vivo sin escanear historial.

#### 5) `visit_evidences` (y opcional `delivery_evidences`)

**Por qué:** evidencias no caben bien como JSON suelto sin Storage.

- id, visit_id, storage_path, content_type, uploaded_by, created_at  
- Bucket privado; URLs firmadas.

#### 6) `field_incidents` (fase reportes/monitoreo)

- id, reported_by, team_id, customer_id nullable, kind, severity, status, notes, lat/lng, created_at  
- Alimenta alertas del dashboard sin inventar eventos.

### 5.4 Diagrama lógico (objetivo)

```
users ←──── staff_team_members ────► staff_teams
  │                                      │
  ├── customer_assignments ──► customers ◄── customer_locations
  │                              │
  ├── field_routes ──► field_route_stops ──► sales_visits ──► visit_evidences
  ├── gps_pings / gps_last_positions
  ├── account_activation_tokens
  │
  ├── orders ──► pick_lists
  └── delivery_routes ──► route_stops (order_id)
```

### 5.5 Qué **no** crear

- Segunda tabla de autenticación.  
- Duplicar `customers` como “establecimientos”.  
- Reutilizar `delivery_routes` para visitas.  
- Tabla de “contraseñas en claro” o códigos sin hash.  
- GPS sin política de retención y sin consentimiento de dispositivo.

---

## 6. Flujos de trabajo

### 6.1 Alta y activación de personal

1. Admin (o supervisor autorizado) crea ficha en `/logistica/vendedores` (o admin usuarios + perfil).  
2. Se inserta `users` con `is_active=false` o `must_change_password=true`, rol destino, DNI, teléfono, `employee_code`.  
3. API servidor genera token aleatorio → guarda **hash** en `account_activation_tokens` → devuelve código/enlace **una vez**.  
4. El personal abre `/logistica/activar` (o deep link móvil) → valida token en servidor → `auth.admin` / invite / updateUser **solo en servidor** → marca token usado.  
5. Login normal con email/password. DNI nunca autentica.

### 6.2 Equipos y cartera

1. Crear `staff_teams` y asignar supervisor + vendedores.  
2. Asignar cartera (`customer_assignments` / `default_seller_id`) solo admin/supervisor del equipo.  
3. RLS: vendedor ve solo su cartera; supervisor solo carteras de su equipo.

### 6.3 Ruta comercial y visita

1. Supervisor/vendedor planifica `field_routes` + stops ordenados.  
2. Vendedor inicia ruta → registra visita (llegada GPS, resultado, salida, evidencia).  
3. Visita queda `validation_status=pendiente`.  
4. Supervisor valida/rechaza.  
5. Reportes leen visitas validadas vs planificadas.

### 6.4 Pedido → entrega (sin romper admin)

1. Visita con outcome `pedido` o conversión desde cotización → `orders` (ya existe).  
2. Almacén: picking en `/admin/logistica`.  
3. Despacho: `delivery_routes` + `route_stops` (repartidor).  
4. Opcional: vista de solo lectura / operación ligera en `/logistica` para repartidor **leyendo las mismas tablas**.

### 6.5 Monitoreo GPS

1. App móvil (foreground; background solo con permiso y justificación UX).  
2. Insert `gps_pings` con sesión del usuario.  
3. Upsert última posición.  
4. Mapa `/logistica/mapa` lee últimas posiciones del alcance permitido.  
5. Retención automática borra historial viejo.

---

## 7. Capa de aplicación (sin duplicar sistemas)

### 7.1 Web `/logistica`

- Conservar shell y páginas actuales.  
- Ampliar `lib/logistics/*` con módulos de lectura/escritura **scoped**.  
- APIs Route Handlers para: activación, emisión de tokens, operaciones que requieran service role, reportes pesados.  
- Storage: evidencias con políticas por rol.

### 7.2 `/admin` y `/admin/logistica`

- Siguen siendo fuente de verdad de almacén/picking/entregas.  
- No sustituir; integrar por IDs (`orders`, `delivery_routes`).

### 7.3 Móvil

- Misma Auth y RLS.  
- Prioridad de sync: cartera → visitas → GPS → evidencias.  
- Cola offline (SQLite) → sync cuando hay red; conflictos: “servidor gana” en cartera; visitas con idempotency key.

---

## 8. Migraciones SQL previstas (orden lógico)

> **Ninguna se ejecuta en esta etapa.** Cada una requiere OK y verificación en staging.

| # | Migración | Contenido | Dependencias |
|---|---|---|---|
| 0 | Introspección | Dump `pg_policies` de `customers`/`users` + confirmación de tablas live | Acceso SQL |
| 1 | `008_staff_profile.sql` | Columnas de personal en `users` (+ índices únicos DNI/código) | — |
| 2 | `009_teams.sql` | `staff_teams`, `staff_team_members` + RLS | 1 |
| 3 | `010_activation.sql` | `account_activation_tokens` + RLS (solo service/admin insert) | 1 |
| 4 | `011_field_routes.sql` | `field_routes`, `field_route_stops` + RLS | 1–2 |
| 5 | `012_visits_extend.sql` | Extensión `sales_visits` + `visit_evidences` | 4 |
| 6 | `013_gps.sql` | `gps_pings`, última posición, retención | 1–2 |
| 7 | `014_incidents.sql` | `field_incidents` (opcional temprano) | 2 |
| 8 | `006` (existente) | Aplicar/ajustar RLS vendedor **después** de conocer policies live | 0 |
| 9 | `015_rls_team_scope.sql` | Acotar supervisor por equipo en CRM/visitas/rutas/GPS | 2 + 8 |

**Criterio para `field_routes`:** necesario y justificado (§5.3.3).  
**Criterio para `gps_pings`:** necesario para monitoreo continuo; el check-in de visita no lo sustituye.

---

## 9. Plan de implementación por fases

### Fase A — Cierre de seguridad y verdad de esquema *(sin UI nueva)*

- Introspección live de políticas.  
- Inventario de tablas reales vs SQL del repo.  
- Decisión: aplicar `006` tal cual, o variante.  
- **No** escribir aún a `customers`/`users` RLS sin prueba.

### Fase B — Personal y activación

- Perfil de personal + códigos internos.  
- Emisión/consumo de tokens (API servidor).  
- UI `/logistica/vendedores` (CRUD scoped).  
- Pruebas: token reutilizado falla; expirado falla; service_role no en cliente.

### Fase C — Equipos y alcance supervisor

- Teams + membership.  
- RLS scoped.  
- Dashboard filtra por equipo real.

### Fase D — Cartera y establecimientos (escritura controlada)

- Asignación de cartera desde `/logistica`.  
- Edición de ubicaciones con validación de coords.  
- Preservar lecturas Fase 2.

### Fase E — Rutas comerciales

- CRUD `field_routes` / stops, ordenamiento, asignación.  
- Distinción clara en UI vs “Rutas de entrega” de admin.

### Fase F — Visitas operativas

- Alta/edición desde web + sync móvil.  
- Checkout, validación supervisor, evidencias Storage.  
- No romper pantalla de visitas admin.

### Fase G — GPS y mapa en vivo

- Pings + última posición.  
- Controles de privacidad y retención.  
- Mapa consume datos reales; sin mocks.

### Fase H — Reparto en campo (puente)

- Vistas `/logistica` sobre `delivery_routes` existentes para `repartidor`.  
- Sin duplicar tablas de entrega.

### Fase I — Reportes

- Ventas, visitas, cumplimiento de rutas de campo, productividad por equipo, entregas, incidencias.  
- Consultas/materialized views si hace falta rendimiento.

### Fase J — Endurecimiento

- Auditoría, rate limits en activación, pruebas E2E de permisos, checklist de no regresión `/` y `/admin`.

---

## 10. Conexión con la app móvil

| Capa | Estrategia |
|---|---|
| Auth | Mismo Supabase Auth; roles `vendor` / `supervisor` / (`repartidor` si aplica) |
| Datos | Mismas tablas; cliente anon + sesión; RLS |
| Activación | Deep link a flujo web o pantalla que llama API de activación |
| Visitas | POST autenticado a `sales_visits`; idempotency-key |
| GPS | Plugin Capacitor Geolocation; opt-in; no background sin consentimiento |
| Offline | Cola local → sync; no service_role |
| Build | Sigue fuera del bundle Next; no mezclar en Vercel |

---

## 11. Pruebas necesarias

### Seguridad

- Matrix RLS por rol (admin, supervisor de equipo A, vendor A, vendor B, repartidor, editor, anon).  
- Token de activación: un uso, expiración, hash no reversible.  
- Imposibilidad de escalar `users.role` desde cliente.  
- Supervisor B no lee equipo A.  
- Vendor no lee cartera ajena ni GPS ajeno.  
- Service role ausente en bundle web y APK.

### Funcional

- Alta personal → activación → login → ver solo su alcance.  
- Asignar cartera → aparece en web y móvil.  
- Planificar ruta comercial → completar visitas → validación.  
- Pedido → picking admin → ruta de entrega → POD.  
- Mapa: solo coords válidas; sin pings = vacío claro.  
- Retención GPS borra filas antiguas.

### Regresión

- `/` cotizaciones (service role en API) intactas.  
- `/admin` y `/admin/logistica` intactos.  
- Móvil build/typecheck.  
- `proxy.ts` no rompe admin.

### No funcionales

- Índices en (seller, visited_at), (user_id, recorded_at), (route_id, sequence).  
- Límites de subida de evidencias.  
- Rate limit en `/api/.../activation`.

---

## 12. Riesgos y decisiones pendientes (requieren tu OK)

1. **¿Extender `users` o crear `staff_profiles`?** Recomendación: extender `users`.  
2. **¿`repartidor` entra a `/logistica` o solo admin?** Recomendación: lectura/operación ligera en `/logistica` en Fase H.  
3. **¿Aplicar `006` antes o después de teams?** Recomendación: introspección → `006` o variante → luego team scope.  
4. **Retención GPS:** 30 vs 90 días.  
5. **Background GPS:** ¿sí en v1 o solo foreground? Recomendación v1: foreground + “compartir ubicación en jornada”.  
6. **Cualquier cambio a `lib/admin-permissions.ts`:** vetado hasta aprobación puntual.

---

## 13. Entregable de esta etapa

- Este documento: `logistica/docs/ARQUITECTURA-FUNCIONAL.md`  
- **Sin** modificación de código funcional.  
- **Sin** SQL ejecutado.  
- **Sin** cambios de datos.

### Siguiente paso tras tu aprobación

Empezar por **Fase A** (introspección live + plan concreto de RLS) y, con OK separado, **Fase B** (personal + activación).

---

*Documento preparado para revisión. No implementar hasta autorización explícita.*
