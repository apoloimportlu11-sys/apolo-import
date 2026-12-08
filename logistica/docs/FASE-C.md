# Fase C — Equipos y alcance supervisor

## C.1 (este pase) — cimiento

**Estado live (2026-12-08):**  
- C.1 checklist `016` **7/7 ok**  
- C.2 checklist `017` **8/8 ok** (`is_crm_manager` solo admin)

**SQL:** `logistica/sql/016_staff_teams.sql`

- Tablas `staff_teams` + `staff_team_members`
- Helpers: `is_staff_admin`, `is_active_supervisor`, `staff_in_team`, `staff_shares_team`, `staff_can_manage_team`
- RLS de equipos (admin crea/edita; supervisor gestiona miembros de sus equipos; lectura por membresía)
- Política `users_select_own`: supervisor ve compañeros de equipo

**UI:** `/logistica/equipos` (admin + supervisor)

**Importante:** `is_crm_manager()` **sigue global** para supervisor. El acotamiento de cartera/visitas/rutas es **C.2**.

## Cómo aplicar

1. Supabase → SQL Editor → pegar `016_staff_teams.sql` → Run  
2. Abrir `/logistica/equipos`  
3. Admin crea equipo → agrega supervisor + vendedores  

## C.2 — alcance RLS por equipo

**SQL (partido por deadlock):**  
1. `017a_team_scope_helpers.sql`  
2. `017b_team_scope_customers.sql`  
3. `017c_team_scope_visits.sql`  
4. `017d_team_scope_routes_orders.sql`  
**Checklist:** `017_team_scope_checklist.sql`

### Cambios

- `is_crm_manager()` / `is_orders_manager()` → **solo admin**
- `seller_can_access_customer` → admin | cartera vendor | supervisor sobre vendedores de su equipo
- `staff_supervises_user` / `crm_can_manage_seller`
- Políticas: `customers`, assignments, visitas, `field_routes`, insert pedidos
- Un solo admin previsto: cuenta `apoloimportlu11`

### Cómo aplicar (evitar deadlock)

El error `40P01 deadlock` ocurre si `npm run dev` / PostgREST tiene locks en las mismas tablas.

1. Confirmar equipo: supervisor con `member_role=supervisor` + vendedores.  
2. **Pausa** `npm run dev` (Ctrl+C en la terminal).  
3. Ejecuta **uno por uno** `017a` → `017b` → `017c` → `017d`.  
4. Corre `017_team_scope_checklist.sql` (todo `true`, incluido `is_crm_manager_is_admin_only`).  
5. Reinicia `npm run dev` y smoke: supervisor solo ve su equipo; admin ve todo.

### Riesgo

Supervisor **sin** membresía de equipo queda sin cartera CRM (correcto).  
Si `017` monolítico falló a medias: no pasa nada grave; `017a–d` son idempotentes.
