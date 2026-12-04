# Fase A — Auditoría de seguridad y esquema real

**Fecha:** 2026-12-04  
**Proyecto Supabase (host):** `qxzwzqaipslfsieporti.supabase.co`  
**Alcance autorizado:** solo lectura. **Sin migraciones, sin cambios de RLS, sin DML, sin cambios funcionales.**

### Leyenda de evidencia

| Etiqueta | Significado |
|---|---|
| **CONFIRMADO-SUPABASE** | Observado vía API REST de solo lectura contra el proyecto live |
| **CONFIRMADO-REPO** | Definido en SQL/código del repositorio |
| **PENDIENTE** | Requiere `pg_policies` / conexión Postgres (no disponible en este entorno) |

---

## 0. Limitación de acceso (crítica)

| Recurso | Estado en `.env.local` |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` + publishable/anon | Presente |
| `SUPABASE_SERVICE_ROLE_KEY` / secret | Presente (usado solo para SELECT de inventario) |
| `POSTGRES_PASSWORD` | **Vacío** |
| `POSTGRES_URL_NON_POOLING` | **Vacío** |

**Consecuencia:** no fue posible consultar `pg_policies`, `pg_tables.rowsecurity`, `pg_indexes` ni `information_schema` vía SQL.

La API PostgREST **no expone** el catálogo de políticas. Por tanto, los **nombres y textos exactos** de las políticas RLS en vivo quedan **PENDIENTE**.

Sí se pudo inferir, con evidencia REST:

- Existencia / ausencia de tablas.
- Columnas presentes vs ausentes (error `42703`).
- Conteos de filas (service role).
- Que el rol `anon` no lee filas de tablas con datos (mientras service sí) → RLS activo o denegación efectiva para `anon`.

**Para cerrar el PENDIENTE:** pegar en Supabase SQL Editor el script del §11 (solo `SELECT`) y adjuntar el resultado. No se intentó alterar la base ni “arreglar” la falta de password.

---

## 1. Inventario real del esquema

### 1.1 Tablas objetivo — existencia live

| Tabla | ¿Existe en Supabase? | Filas (aprox.) | Evidencia |
|---|---|---|---|
| `users` | Sí | 3 | CONFIRMADO-SUPABASE |
| `customers` | Sí | 439 | CONFIRMADO-SUPABASE |
| `customer_assignments` | Sí | 3 | CONFIRMADO-SUPABASE |
| `customer_locations` | Sí | 0 | CONFIRMADO-SUPABASE |
| `sales_visits` | Sí | 1 | CONFIRMADO-SUPABASE |
| `orders` | Sí | 1 | CONFIRMADO-SUPABASE |
| `order_lines` | Sí | ≥1 | CONFIRMADO-SUPABASE |
| `order_status_history` | Sí | 2 | CONFIRMADO-SUPABASE |
| `delivery_routes` | Sí | 0 | CONFIRMADO-SUPABASE |
| `route_stops` | Sí | 0 | CONFIRMADO-SUPABASE |
| `warehouses` / `warehouse_stock` | Sí | 2 / 395 | CONFIRMADO-SUPABASE |
| `customer_workbooks` | Sí | ≥1 | CONFIRMADO-SUPABASE |
| `pick_lists` / `pick_list_lines` | Sí | ≥1 | CONFIRMADO-SUPABASE |
| `stock_transfers` (+ lines) | Sí | 0 | CONFIRMADO-SUPABASE |
| `audit_events` | Sí | 0 | CONFIRMADO-SUPABASE |
| `quotes` | Sí | 3 | CONFIRMADO-SUPABASE |
| `field_routes` / `field_route_stops` | **No** | — | CONFIRMADO-SUPABASE (PGRST205) |
| `gps_pings` | **No** | — | CONFIRMADO-SUPABASE |
| `staff_teams` / `staff_team_members` | **No** | — | CONFIRMADO-SUPABASE |
| `account_activation_tokens` | **No** | — | CONFIRMADO-SUPABASE |
| `visit_evidences` / `field_incidents` | **No** | — | CONFIRMADO-SUPABASE |

### 1.2 Columnas críticas

| Objeto | Presente | Ausente (error 42703) | Evidencia |
|---|---|---|---|
| `users` | `id, name, email, role, is_active, created_at, updated_at` | `document_id`, `phone`, `employee_code` (y resto de perfil laboral) | CONFIRMADO-SUPABASE |
| `customers` | Incluye `document_id`, `address`, `is_active`, `default_seller_id`, `zone`, … | — (extensión CRM aplicada) | CONFIRMADO-SUPABASE |
| `sales_visits` | `customer_id, seller_user_id, location_id, visited_at, checkin_lat/lng, outcome, notes, …` | `checkout_at`, `validation_status`, `field_route_stop_id` | CONFIRMADO-SUPABASE |
| `customer_assignments` | `customer_id, seller_user_id, is_primary, assigned_by, created_at` | — | CONFIRMADO-SUPABASE |
| `orders` | `code, customer_id, seller_user_id, warehouse_id, status, …` | — | CONFIRMADO-SUPABASE |
| `delivery_routes` / `route_stops` | Esquema de entrega accesible vía REST | — | CONFIRMADO-SUPABASE |

### 1.3 Roles en `users`

| Rol | Cantidad | Evidencia |
|---|---|---|
| `admin` | 1 | CONFIRMADO-SUPABASE |
| `editor` | 1 | CONFIRMADO-SUPABASE |
| `vendor` | 1 | CONFIRMADO-SUPABASE |
| `supervisor` | 0 | CONFIRMADO-SUPABASE |
| `almacen` / `repartidor` | 0 | CONFIRMADO-SUPABASE |

### 1.4 Cartera (dato operativo)

| Métrica | Valor | Evidencia |
|---|---|---|
| Clientes totales | 439 | CONFIRMADO-SUPABASE |
| Con `default_seller_id` no nulo | 3 | CONFIRMADO-SUPABASE |
| Filas en `customer_assignments` | 3 | CONFIRMADO-SUPABASE |
| Ubicaciones GPS de locales | 0 | CONFIRMADO-SUPABASE |

> Nota: un snapshot anterior (`FASE-0-RLS.md`) reportaba 0 asignaciones y 0 `default_seller_id`. **El live actual ya tiene 3 asignaciones y 3 defaults.** Evidencia actual prevalece.

---

## 2. Políticas RLS encontradas

### 2.1 Lo que se pudo observar en vivo

| Observación | Evidencia |
|---|---|
| `anon` obtiene HTTP 200 y **0 filas** en `users`, `customers`, `customer_assignments`, `sales_visits`, `orders`, `delivery_routes`, etc., mientras service role ve filas | CONFIRMADO-SUPABASE |
| Interpretación: para tablas con datos, **hay denegación efectiva a `anon`** (RLS habilitado sin política permisiva para anon, o equivalente) | CONFIRMADO-SUPABASE (inferido) |
| Nombres de políticas, `cmd`, `qual`, `with_check`, `permissive/restrictive` | **PENDIENTE** (`pg_policies`) |
| Flag `relrowsecurity` por tabla | **PENDIENTE** |
| Políticas duplicadas / contradictorias (OR permisivo) | **PENDIENTE** en vivo; **riesgo documentado en repo** si coexisten `*_crm` y `*_scoped` |

### 2.2 Políticas definidas en el repositorio (no verificadas como “aplicadas”)

#### CRM — `002_crm_field.sql` (**CONFIRMADO-REPO**)

| Tabla | Política | Alcance |
|---|---|---|
| `customer_locations` | `customer_locations_crm` FOR ALL | `is_crm_seller()` → admin, supervisor, **vendor** (sin filtro de cartera) |
| `customer_assignments` | `customer_assignments_crm` FOR ALL | Igual: cualquier vendedor ve/escribe **todas** las asignaciones |
| `sales_visits` | `sales_visits_crm` FOR ALL | Manager o `seller_user_id = auth.uid()` (select/update propios; insert propio) |
| `customers` / `users` | *(ninguna en este archivo)* | Explícitamente no tocadas |

#### Pedidos — `003_orders.sql` (**CONFIRMADO-REPO**)

| Política | Problema conocido |
|---|---|
| `orders_select_staff` | Incluye `is_orders_staff()` → **vendor ve todos los pedidos** |
| `orders_write_staff` | Vendor puede escribir pedidos ajenos |
| `order_lines_staff` / `order_status_history_staff` | Misma amplitud |

#### Picking — `004_picking_transfers.sql` (**CONFIRMADO-REPO**)

| Política | Problema conocido |
|---|---|
| `pick_lists_ops` / `pick_list_lines_ops` | `is_warehouse_ops() OR is_orders_staff()` → vendor opera picking |

#### Entrega — `005_routes_delivery.sql` (**CONFIRMADO-REPO**)

| Política | Diseño |
|---|---|
| `delivery_routes_access` | Manager (`admin`/`supervisor`/`almacen`) **o** `driver_user_id = auth.uid()` |
| `route_stops_access` | Manager o paradas de ruta cuyo driver es el usuario |

Diseño razonable para repartidor; **supervisor sigue siendo global** en entrega (no por equipo).

#### Endurecimiento vendedor — `006_seller_rls.sql` (**CONFIRMADO-REPO**, aplicación live **PENDIENTE**)

Sustituye las políticas amplias anteriores por políticas `*_scoped` (cartera / dueño). **No toca** `customers` ni `users`.

---

## 3. Estado de RLS por tabla (síntesis)

| Tabla | RLS esperado (repo) | Denegación anon live | Texto de políticas live | ¿006 aplicado? |
|---|---|---|---|---|
| `users` | No definido en repo | Sí (0 filas) | **PENDIENTE** | N/A (006 no lo toca) |
| `customers` | No definido en repo | Sí (0 vs 439) | **PENDIENTE** | N/A |
| `customer_assignments` | 002 amplio → 006 scoped | Sí (0 vs 3) | **PENDIENTE** | **PENDIENTE** |
| `customer_locations` | 002 amplio → 006 scoped | Sí (vacía) | **PENDIENTE** | **PENDIENTE** |
| `sales_visits` | 002 parcial → 006 scoped | Sí (0 vs 1) | **PENDIENTE** | **PENDIENTE** |
| `orders` (+ líneas/hist.) | 003 amplio → 006 scoped | Sí | **PENDIENTE** | **PENDIENTE** |
| `delivery_routes` | 005 driver/manager | Sí (vacía) | **PENDIENTE** | 006 no lo toca |
| `route_stops` | 005 | Sí (vacía) | **PENDIENTE** | 006 no lo toca |

**Hipótesis de trabajo (no afirmada como hecho live):** el entorno tiene aplicadas migraciones 001–005 / hojas CRM (tablas y columnas lo demuestran), y **es probable** que aún rijan las políticas pre-006. Confirmar solo con `pg_policies`.

---

## 4. Comparación repositorio ↔ Supabase

| Elemento | Repo | Live | Veredicto |
|---|---|---|---|
| Tablas CRM + pedidos + almacén + entrega | SQL 001–005 | Existen | Alineado (CONFIRMADO-SUPABASE) |
| Extensión columnas `customers` | 002 / sheet | Presentes | Alineado |
| Perfil laboral en `users` | Arquitectura Fase B | Ausente | Gap esperado |
| `field_routes`, GPS, teams, tokens | Arquitectura futura | Ausentes | Gap esperado |
| Extensión visitas (checkout/validación) | Arquitectura | Ausente | Gap esperado |
| Políticas 002/003/004/005 | En SQL | ¿Aplicadas? | **PENDIENTE** nombres |
| `006_seller_rls.sql` | Escrito + verify | No demostrable vía REST | **PENDIENTE**; FASE-0 lo trataba como no aplicado |
| Políticas `customers` / `users` | Ausentes en repo | Desconocidas | **PENDIENTE** + riesgo alto |

---

## 5. Evaluación de `006_seller_rls.sql`

### 5.1 ¿Puede aplicarse tal cual?

| Criterio | Evaluación |
|---|---|
| Idempotencia (`DROP POLICY IF EXISTS` de nombres conocidos) | Sí, **si** en live existen exactamente esos nombres de 002/003/004 |
| Riesgo si hay políticas **otras** con nombres distintos y `FOR ALL` permisivo | **Alto:** en Postgres las políticas permisivas se combinan con **OR**; dejar una vieja anula el cierre |
| Cobertura `customers` / `users` | **Ninguna** — 006 lo declara explícitamente |
| Alcance supervisor | Sigue siendo **global** vía `is_crm_manager()` / `is_orders_manager()` / `is_warehouse_ops()` — **no** hay equipos |
| Entrega (`delivery_routes`) | No la modifica (correcto) |
| Script de verify | Existe (`006_seller_rls_verify.sql`) con `ROLLBACK` — apto post-aplicación |

### 5.2 Recomendación

1. **No aplicar `006` todavía** hasta obtener dump de `pg_policies` (§11).  
2. Si los nombres coinciden con 002/003/004 → `006` puede aplicarse **casi tal cual** como endurecimiento vendedor.  
3. Si aparecen políticas extra en CRM/pedidos → variante **`006b`**: `DROP` también de esos nombres, o recreación controlada.  
4. Tras teams (Fase C), se necesitará **`015_rls_team_scope`** (o similar): `is_crm_manager()` ya no debe equivaler a “todo el mundo” para supervisores.  
5. Cierre separado y obligatorio de **`customers`** y **`users`** (fuera de 006).

**Veredicto:** `006` es la base correcta para el vendedor, pero **no es suficiente** ni **seguira aplicarse a ciegas** sin el inventario live de políticas.

---

## 6. Matriz de permisos propuesta (objetivo)

> Esta matriz es de **diseño** (CONFIRMADO-REPO vía arquitectura aprobada). Hoy **no** está implementada en RLS live (equipos inexistentes; supervisor≈admin).

| Recurso | Admin | Supervisor | Vendedor | Repartidor |
|---|---|---|---|---|
| `users` (lectura staff) | Global | Miembros de su equipo | Propio perfil | Propio perfil |
| `users.role` / activación | Solo admin (servidor) | Emisión limitada de tokens de su equipo (API) | No | No |
| `customers` | Global | Cartera de su equipo | Solo su cartera | No (salvo POD lectura puntual futura) |
| `customer_assignments` | CRUD | CRUD de su equipo | SELECT propio | No |
| `customer_locations` | CRUD | Equipo | SELECT/UPDATE de su cartera | No |
| `sales_visits` | Global | Equipo + validación | CRUD propio + cartera | No |
| `field_routes` / stops | Global | Equipo | Propias asignadas | No |
| `gps_pings` | Global | Equipo | Insert/select propios | Insert/select propios (si aplica) |
| `orders` | Global | Equipo / ops según regla | Propios + cartera | Lectura de pedidos en su ruta |
| `delivery_routes` / `route_stops` | Global | Ops entrega (hoy global; luego scoped) | No | Solo asignadas |
| Picking / almacén | Global | Según rol ops | No (post-006) | No |

**Separación de dominios:** rutas comerciales ≠ `delivery_routes`.

---

## 7. Riesgos identificados

| ID | Riesgo | Severidad | Estado |
|---|---|---|---|
| R1 | Políticas 002/003/004 permiten a **cualquier vendor** ver/editar asignaciones, geo, pedidos y picking ajenos | Alta | CONFIRMADO-REPO; live **PENDIENTE** (probable si 006 no aplicado) |
| R2 | `customers` sin políticas en repo: un authenticated podría leer **439** establecimientos + DNI/teléfonos | Alta | Repo CONFIRMADO; live **PENDIENTE** |
| R3 | `users` sin cierre en repo: posible lectura de emails/roles o **UPDATE de `role`** (escalamiento) | Crítica | Repo CONFIRMADO; live **PENDIENTE** |
| R4 | Supervisor = acceso global CRM/pedidos (`is_crm_manager`) sin modelo de equipo | Media–Alta | CONFIRMADO-REPO; tablas de equipo ausentes en live |
| R5 | Aplicar 006 sin dump: política huérfana permisiva deja fuga por OR | Alta | Metodológico |
| R6 | Service role en servidor está bien; filtrado solo en UI de `/logistica` **no** es seguridad | Alta (producto) | CONFIRMADO-REPO (lecturas server-side actuales) |
| R7 | App móvil con anon + sesión: si R1/R2 son reales, el APK expondría datos | Alta | CONFIRMADO-REPO + FASE-0 |
| R8 | Sin evidencia de políticas restrictivas (`AS RESTRICTIVE`) | Info | **PENDIENTE** |
| R9 | Datos personales en clientes (document_id, phone) con geo futura | Media | CONFIRMADO-SUPABASE (columnas) |
| R10 | No hay retención/GPS aún; riesgo futuro si se implementa sin RLS/retención | Media | Diseño |

**Acceso cruzado entre vendedores:** bajo el SQL 002/003, **sí** (CONFIRMADO-REPO). Bajo 006, select/insert acotados a cartera/dueño (CONFIRMADO-REPO). Live: **PENDIENTE**.

---

## 8. Recomendaciones de corrección (no ejecutadas)

1. **Completar introspección SQL** con el script del §11 (password DB o SQL Editor).  
2. **Inventariar y documentar** cada policy live de las 8 tablas + `order_*`, `pick_*`, `customer_workbooks`.  
3. **Aplicar 006** solo tras confirmar nombres; si no coinciden → variante `006b`.  
4. **Cerrar `customers`:** SELECT por manager / cartera (`seller_can_access_customer`); escritura manager; preservar flujos de cotización que usan **service role**.  
5. **Cerrar `users`:** SELECT propio o managers; **prohibir** a authenticated cambiar `role`/`is_active` (solo service role / API admin).  
6. **No publicar APK de campo** contra producción hasta R1–R3 cerrados.  
7. **Introducir teams** antes de tratar al supervisor como “admin ligero” en producto.  
8. Mantener **`admin-permissions.ts` intacto** hasta autorización específica.  
9. Toda emisión de activación / Auth admin: **solo Route Handler**, nunca cliente.

---

## 9. Migraciones futuras necesarias (orden sugerido)

> Ninguna autorizada aún. Referencia alineada a `ARQUITECTURA-FUNCIONAL.md`.

| Orden | Artefacto | Propósito |
|---|---|---|
| A0 | Dump `pg_policies` (manual) | Cerrar PENDIENTES |
| A1 | `006` o `006b` | Endurecer vendedor en CRM/pedidos/picking |
| A2 | `007_customers_users_rls.sql` (nuevo) | Cerrar `customers` + `users` con pruebas |
| B | `008_staff_profile.sql` | DNI, teléfono, código interno, flags |
| B | `010_activation.sql` | Tokens hasheados de un solo uso |
| C | `009_teams.sql` + `015_rls_team_scope.sql` | Equipos y acote de supervisor |
| E | `011_field_routes.sql` | Rutas comerciales |
| F | `012_visits_extend.sql` + evidencias | Checkout, validación, Storage |
| G | `013_gps.sql` | Pings + retención |
| I | Reportes / incidencias según necesidad | Vistas o `field_incidents` |

---

## 10. Pruebas de seguridad que deberán ejecutarse

### 10.1 Antes de aplicar cambios (baseline)

- [ ] Ejecutar §11 y archivar resultado.  
- [ ] Confirmar `relrowsecurity = true` en las 8 tablas.  
- [ ] Listar grants `anon` / `authenticated` / `service_role`.

### 10.2 Tras `006` / `006b` (script verify + manual)

- [ ] Vendor A no SELECT asignaciones ni pedidos de Vendor B.  
- [ ] Vendor A no INSERT visita fuera de cartera ni con otro `seller_user_id`.  
- [ ] Vendor A no UPDATE/DELETE picking ajeno.  
- [ ] Admin sigue viendo global.  
- [ ] `006_seller_rls_verify.sql` completa sin `FALLO:` y hace `ROLLBACK`.

### 10.3 Tras cierre `customers` / `users`

- [ ] Vendor no lista los 439 clientes; solo cartera.  
- [ ] Vendor no UPDATE `users.role` ni el de terceros.  
- [ ] Cotización pública (service role) sigue creando/leyendo lo necesario.  
- [ ] Panel `/admin/usuarios` (service o políticas manager) sigue operando.

### 10.4 Tras teams

- [ ] Supervisor equipo A no lee equipo B (visitas, cartera, GPS).  
- [ ] Matriz §6 cubierta con pruebas automatizadas o SQL `SET LOCAL ROLE` / JWT de prueba.

### 10.5 Regresión

- [ ] `/`, `/admin`, `/admin/logistica`, `/logistica` login.  
- [ ] Móvil: login + cartera; sin fuga de clientes globales.

---

## 11. Script SQL de solo lectura (para cerrar PENDIENTES)

Ejecutar en **Supabase → SQL Editor** (no modifica datos):

```sql
-- Fase A — introspección (solo SELECT)
select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in (
    'users','customers','customer_assignments','customer_locations',
    'sales_visits','orders','order_lines','order_status_history',
    'delivery_routes','route_stops','customer_workbooks',
    'pick_lists','pick_list_lines'
  )
order by 1;

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'users','customers','customer_assignments','customer_locations',
    'sales_visits','orders','order_lines','order_status_history',
    'delivery_routes','route_stops','customer_workbooks',
    'pick_lists','pick_list_lines'
  )
order by tablename, policyname;

select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'users','customers','customer_assignments','customer_locations',
    'sales_visits','orders','delivery_routes','route_stops'
  )
order by table_name, ordinal_position;
```

Con ese resultado se podrá afirmar si `006` aplica tal cual o requiere variante, y redactar el SQL de cierre de `customers`/`users`.

---

## 12. Condición de finalización de Fase A

| Entregable | Estado |
|---|---|
| Inventario real (tablas/columnas/conteos/roles) | Hecho (CONFIRMADO-SUPABASE) |
| Políticas RLS **nombradas** en vivo | **Bloqueado** sin Postgres / SQL Editor |
| Comparación 002/006/pedidos/entregas | Hecha (repo + evidencia parcial live) |
| Evaluación de `006` | Hecha: no aplicar a ciegas; base útil; insuficiente sola |
| Matriz de permisos propuesta | Hecha (diseño) |
| Riesgos y recomendaciones | Hechos |
| Migraciones / pruebas futuras | Listadas |
| Cambios en BD o código funcional | **Ninguno** (cumplido) |

### Siguiente autorización requerida

1. Usuario pega resultado del §11 **o** completa `POSTGRES_URL_NON_POOLING`.  
2. Autorización **independiente** para aplicar correcciones RLS (`006`/`006b` + cierre `customers`/`users`).  
3. Fase B (personal y activación) queda **aparte**, como indicó la autorización.

---

*Fin del informe Fase A. Sin implementación de correcciones.*
