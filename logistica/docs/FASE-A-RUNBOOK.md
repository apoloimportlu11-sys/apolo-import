# Fase A — Runbook (aplicar RLS)

**Fecha refresh:** 2026-12-08  
**Estado:** introspección REST hecha; `pg_policies` **bloqueado** sin Postgres/SQL Editor.

## Snapshot live (REST, 2026-12-08)

| Tabla | Filas aprox. | Notas |
|---|---|---|
| `users` | 5 | Ya tiene `document_id`, `phone`, `employee_code` |
| `customers` | 439 | `anon` recibe 42501 (sin GRANT SELECT) |
| `customer_assignments` | 43 | Antes 3 |
| `customer_locations` | 162 | Antes 0 |
| `sales_visits` | 2 | Sin `checkout_at` / evidencias |
| `field_routes` / stops | 3 / 45 | **Existen** (antes no) |
| `account_activation_tokens` | 0 | **Existe** |
| `staff_teams`, `gps_pings`, `visit_evidences` | — | No existen |

## Veredicto live (2026-12-08) — esquema RLS **cerrado**

Checklist `000_fase_a_helpers_checklist.sql`: **21/21 ok** (funciones, 3 triggers, índice primaria).

| Tema | Estado |
|---|---|
| Políticas CRM/pedidos scoped (`006`) | Confirmado en vivo |
| Políticas `customers` scoped (`008`) | Confirmado en vivo |
| Triggers vendor + after_insert assignment | Confirmado |
| RPC `crm_create_my_establishment` / patch admin | Confirmado |
| Índice 1 primaria por cliente | Confirmado |
| RLS ON `customers` / `users` / tokens | Confirmado |
| `users` | Políticas `users_*`; admin ve todos; supervisor **no** lista users por RLS (gap Fase C / UX) |
| `account_activation_tokens` | Sin políticas (esperado: solo service_role) |
| Verify comportamental `008` | **OK** (2026-12-08) tras `008_patch_select_returning.sql` — `Success. No rows returned` + ROLLBACK |
| Verify comportamental `006` | **OK** inventario políticas scoped (assignments/locations/visits/orders/picking/workbooks); sin `FALLO:` reportado |
| Smoke UI | Recomendado: admin + vendor cartera; cotización pública |

### Parche 2026-12-08 (INSERT RETURNING) — aplicado

1. `008_patch_select_returning.sql` ejecutado en live  
2. `008_customers_vendor_rls_verify.sql` pasó  

Opcional: correr `006_seller_rls_verify.sql`. Luego smoke UI y cerrar Fase A.

## Orden seguro

1. **Introspección** — ejecutar `logistica/sql/000_fase_a_introspeccion.sql` (solo SELECT).
2. Revisar resultado: si hay políticas permisivas viejas en `customers`/`users`/CRM, anotar nombres.
3. **Aplicar** `logistica/sql/006_seller_rls.sql`.
4. **Verificar** `logistica/sql/006_seller_rls_verify.sql` (hace `ROLLBACK`; no debe haber `FALLO:`).
5. **Aplicar** `logistica/sql/008_customers_vendor_rls.sql`.
6. **Verificar** `logistica/sql/008_customers_vendor_rls_verify.sql` (hace `ROLLBACK`).
7. Smoke UI: login admin + vendor; vendor solo ve cartera; cotización pública sigue funcionando.

## Alternativa al SQL Editor

Agregar en `.env.local` (sin compartirlo en chat):

```
POSTGRES_URL_NON_POOLING=postgresql://postgres:...@db.<ref>.supabase.co:5432/postgres
```

Con eso el agente puede leer `pg_policies` y guiar el apply con más precisión.

## No hacer todavía

- No aplicar `008` sin haber corrido (o al menos leído) el resultado de introspección.
- No tocar `lib/admin-permissions.ts`.
- No crear `staff_teams` / `gps_pings` en esta fase (eso es C / G).
