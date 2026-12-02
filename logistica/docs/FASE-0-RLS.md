# Fase 0 — RLS del vendedor

Migración: [`../sql/006_seller_rls.sql`](../sql/006_seller_rls.sql).  
Comprobación: [`../sql/006_seller_rls_verify.sql`](../sql/006_seller_rls_verify.sql).

**Estado en vivo: no aplicada.** El entorno local no tiene `POSTGRES_URL_NON_POOLING` ni contraseña de Postgres. La API de Supabase no expone `pg_policies`. El SQL queda listo para el SQL Editor. No se afirma que la base de producción ya tenga estas reglas.

## Identidad y cartera (lo que sí está en el código)

- `public.users.id` se guarda con el `id` de Supabase Auth en el alta y en el callback OAuth.
- Un cliente queda en la cartera del vendedor si `customers.default_seller_id = users.id` o si existe `customer_assignments (customer_id, seller_user_id)`.
- La visita guarda `sales_visits.seller_user_id`.
- El pedido guarda `orders.seller_user_id`. Las líneas cuelgan de `order_lines.order_id`.
- La ruta cuelga de `delivery_routes.driver_user_id`. El rol `vendor` no entra en esas políticas y no se modifican.

Consulta de solo lectura con la service role (sin imprimir personas ni secretos), el día de esta fase:

- `customers`: 277 filas. Ninguna tiene `default_seller_id`.
- `customer_assignments`: 0 filas.
- `users`: 1 admin, 1 editor, 1 vendor. No hay filas `supervisor`, `almacen` ni `repartidor`.
- El rol `anon` recibe 0 filas en `customers`, `users`, `orders`, `sales_visits` y `customer_assignments`. Eso indica que el anon no lee esas tablas. No demuestra qué puede hacer un usuario ya autenticado.

Hasta que un admin o supervisor asigne cartera, un vendedor que cumpla el `006` no podrá crear visitas ni pedidos. El admin sí.

## Bloqueo: `customers` y `users`

El repositorio no define políticas de `public.customers` ni de `public.users`. Sin el texto real de `pg_policies` no se puede cerrar esas tablas: una política permisiva antigua se combina con OR y dejaría el hueco abierto, o una política nueva podría apagar el alta de clientes y el panel de usuarios sin que se pueda comprobar.

No se añadieron políticas para esas dos tablas. El panel web sigue igual. Un vendedor autenticado podría seguir leyendo clientes si la política viva de `customers` es amplia. Eso hay que resolverlo cuando haya conexión SQL, antes de publicar la app.

Tampoco se pudo impedir por RLS que alguien cambie `users.role`. En la app, esa pantalla solo está en la ruta de admin; la base no quedó demostrada.

## Matriz después del `006`

Lectura / alta / cambio / baja. «Propio» significa `seller_user_id = auth.uid()` o cliente asignado, según la fila.

- **admin y supervisor** (`is_crm_manager`, `is_orders_manager`): cartera, visitas, pedidos, líneas, historial y libros. El supervisor comparte esas funciones con el admin. No hay un usuario supervisor en la base leída hoy.
- **vendor**: ve solo sus asignaciones y sus visitas. Crea una visita solo con su id y un cliente de su cartera. Crea un pedido solo a su nombre y sobre un cliente de su cartera. Cambia sus pedidos sin ceder `seller_user_id` ni saltar a un cliente ajeno. No inserta, cambia ni borra asignaciones. No borra visitas, pedidos ni historial. Lee los libros de clientes y no los edita. En picking solo entra a listas de sus pedidos.
- **almacen** (`is_warehouse_ops`, junto con admin y supervisor): sigue leyendo y operando pedidos, líneas, historial de alta y picking. No administra asignaciones ni libros. No crea el pedido de venta (eso queda en admin, supervisor o vendedor de la cartera). No borra listas de picking ajenas: él sí puede borrarlas, el vendedor no.
- **repartidor**: sin cambio. Sigue en sus rutas. Esas políticas no se tocaron.
- **editor**: sin acceso nuevo a CRM, pedidos ni picking.

## Políticas que se sustituyen, y por qué

Se hace `DROP` solo de nombres creados en este repositorio. Si se dejan, su `FOR ALL` permisivo anula las reglas nuevas.

- `customer_assignments_crm`. Cualquier vendedor leía y reescribía todas las asignaciones.
- `customer_locations_crm`. Cualquier vendedor leía y reescribía toda la geolocalización.
- `sales_visits_crm`. El vendedor podía registrar una visita de cualquier cliente.
- `orders_select_staff` y `orders_write_staff`. `is_orders_staff()` incluye `vendor`, así que veía y editaba todos los pedidos.
- `order_lines_staff` y `order_status_history_staff`. Mismo hueco en líneas e historial.
- `customer_workbooks_crm`. Cualquier vendedor podía cambiar las columnas compartidas de la hoja.
- `pick_lists_ops` y `pick_list_lines_ops`. El vendedor operaba el picking de pedidos ajenos.

Las funciones nuevas son `SECURITY DEFINER` con `search_path = public`, el mismo patrón de `is_crm_seller()`. Leen `customers` y `orders` sin volver a disparar el RLS, así que no hay ciclo. `EXECUTE` queda en `authenticated` y `service_role`, no en `anon`.

La app móvil no usa la service role. Este SQL tampoco.

## Efecto en el panel actual

No se editó ninguna página. Cuando el `006` esté aplicado:

- El vendedor sigue viendo en pantalla lo que la app ya filtraba, y la base lo exige.
- El botón de asignar vendedor, si lo usa un `vendor`, lo rechaza la base. Admin y supervisor siguen asignando.
- Crear un pedido o una visita como vendedor exige cartera previa. Hoy la cartera está vacía.
- Almacén ya no inserta pedidos nuevos. Sí puede actualizar los existentes y el picking.

## Cómo ejecutar

1. Supabase → SQL Editor.
2. Pegar y ejecutar `sql/006_seller_rls.sql`.
3. Pegar y ejecutar `sql/006_seller_rls_verify.sql`.
4. El aviso esperado es que el admin ve ambas carteras y el vendedor solo la suya. La transacción hace `ROLLBACK`.
5. Si aparece `FALLO:` o otro error, ejecutar `ROLLBACK` y no dar por cerrada la fase.

La comprobación cubre: admin ve las dos asignaciones; el vendedor no lee la asignación ni el pedido ajenos; no inserta visita en cliente ajeno; no inserta visita con otro `seller_user_id`; sí inserta la visita propia; no crea pedido fuera de cartera; no actualiza el pedido ajeno.

## Siguiente paso de seguridad

Conectar Postgres, leer `pg_policies` de `customers` y `users`, y solo entonces escribir el cierre de esas dos tablas. Hasta eso, no publicar el APK contra datos reales.
