# Apolo Logística — Fase 2 (CRM de campo)

## Objetivo

Cartera de clientes, geolocalización y visitas comerciales para vendedores/supervisores.

## Entregado

- SQL: `logistica/sql/002_crm_field.sql` y `Apolos/supabase_logistics_crm_field.sql`
- Columnas en `customers`: `document_id`, `address`, `is_active`, `default_seller_id`
- Tablas: `customer_locations`, `customer_assignments`, `sales_visits`
- UI: `/admin/logistica/clientes`, `/admin/logistica/visitas`
- Lib: `Apolos/lib/logistics/customers.ts`

## Acción manual

1. Supabase → SQL Editor
2. Ejecutar `Apolos/supabase_logistics_crm_field.sql`
3. Abrir `/admin/logistica/clientes` y `/admin/logistica/visitas`

## Uso rápido

1. Crear/editar cliente y asignar vendedor
2. En la ficha, capturar GPS (“Usar mi GPS”) y guardar ubicación
3. En Visitas, registrar check-in con resultado y notas

## Roles

| Rol | Clientes / Visitas |
|-----|--------------------|
| admin, supervisor | Todo |
| vendor | Su cartera + sus visitas |
| almacen, repartidor | Sin acceso a estas rutas |

## Siguiente (Fase 3)

Pedidos operativos y conversión desde cotizaciones.
