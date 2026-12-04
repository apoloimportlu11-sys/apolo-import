# Fase 2 — Lectura de datos reales en `/logistica`

## Consultas reutilizadas

- `fetchCrmCustomers` (`lib/logistics/customers.ts`) → `customers` (+ filtro de cartera para `vendor` vía `customer_assignments` / `default_seller_id`).
- `fetchSalesVisits` → `sales_visits` (+ join lectura a `customers` y `users`).

## Consulta nueva (solo SELECT)

- `fetchFieldMapPoints` / `fetchFieldLocations` en `lib/logistics/field-read.ts` → `customer_locations` con lat/lng, filtrado en cliente a coordenadas válidas.

## Políticas relevantes (según SQL del repo; 006 no aplicada)

- `customer_locations` / `customer_assignments`: `is_crm_seller()` (admin, supervisor, vendor).
- `sales_visits`: manager (admin/supervisor) o `seller_user_id = auth.uid()`.
- `customers`: sin políticas definidas en el repo; la app filtra cartera del vendedor.

## Restricciones

Solo lectura. Sin migraciones. Sin tocar `/admin/logistica` ni mobile.
