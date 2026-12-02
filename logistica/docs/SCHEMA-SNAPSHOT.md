# Snapshot de schema (introspección live — Fase 0/1)

Fuente: consultas Supabase service role desde el entorno del proyecto.  
No es un dump DDL completo; resume columnas observadas en código + API.

## Tablas existentes (pre-logística)

| Tabla | Columnas observadas |
|-------|---------------------|
| products | id, name, slug, short_description, description, stock, is_featured, is_active, category_id, brand_id, created_at, updated_at, brand, presentation, viscosity, type, subcategory_id, subcategory, image_url, sort_order, line_group_id, price, image_is_placeholder, stock_min, family, attributes, commercial, gallery_urls |
| product_presentations | id, product_id, quantity, unit, package_type, label, sku, price, stock, stock_min, image_url, is_active, sort_order, legacy_product_id, created_at, updated_at |
| inventory_movements | id, product_id, delta, reason, created_by, created_at, presentation_id |
| quotes | id, code, customer_id, client_name, city, phone, status, channel, items, total_items, notes, created_at, updated_at |
| customers | id, name, phone, email, city, notes, created_at, updated_at |
| suppliers | id, name, contact_name, phone, email, notes, is_active, created_at, updated_at |
| product_suppliers | (tabla existe; sin filas en sample) |
| users | id, name, email, role, is_active, created_at, updated_at |
| brands | id, name, slug, logo_url, description, is_active, created_at, updated_at |
| pages | id, slug, title, content, seo_title, seo_description, is_published, created_at, updated_at |
| business_settings | id, business_name, phone, email, address, whatsapp, hours, maps_url, logo_url, primary_color, secondary_color, accent_color, created_at, updated_at |
| media_assets | id, file_name, storage_path, public_url, brand, category, alt_text, byte_size, content_type, created_at, updated_at, created_by |

## Roles observados en `users` (antes de Fase 1)

`admin`, `editor`, `vendor`  
(El código ya contemplaba `almacen` y `cliente`; `supervisor` / `repartidor` se añaden en app.)

## Ausentes antes de migración 001

`warehouses`, `warehouse_stock` → creadas por `001_logistics_foundation.sql`.
