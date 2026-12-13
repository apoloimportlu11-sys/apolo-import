# Features

## Completed
- Centro de despacho `/logistica/reparto` (2026-12-10): cola + rutas + **Rebotes**; POD expandido (hora, receptor, cobro, fotos, stock). Geocerca móvil ~120 m; cierre API `delivery/close` descuenta inventario (`delivery_salida`) si no hubo picking. SQL `021`–`024`.
- App Apolo Repartidor `mobile-reparto/` (2026-12-12): barra inferior con Ruta, Recojo, Transporte, Informe, Mapa y Perfil. Recojo verifica cantidades; transporte pide placa y foto; informe lista entregados, parciales, rebotados y cobro efectivo / Yape / transferencia. El cierre de parada exige ruta `en_curso` más recojo y transporte (si está el SQL `025`). La app prioriza la ruta de hoy si está abierta; si no, muestra la última `planificada` o `en_curso`. «Entregar» y «Abrir» se ocultan hasta completar recojo y transporte. SQL `025`. Hub muestra recojo, placa y totales. Dev `:5174`.
- UI móvil reparto (2026-12-10): login con marca, formularios POD con chips táctiles (relación/cobro), fotos, presencia geocerca y siguiente parada en hero grafito; `Field`/`Button` alineados a tokens `ap-*`.
- Mapa `/logistica/mapa` (2026-12-10): personal en vivo con roles — vendedor pin **V**/traza rojo, repartidor pin **R**/traza azul. Sin clusters; en vivo ≤15 min; locales off por defecto. Cámara quieta (no reencuadra en cada poll). «En vivo ahora» es clicable y hace `flyTo` al pin. App repartidor: toggle «Compartir ubicación» en Ruta.
- Fase F.1 visitas (2026-12-08): checkout/validación/evidencias live (checklist 018 12/12). UI `/logistica/visitas` + `VisitEvidencePanel`. Sync móvil = F.2.
- Fase C.1 equipos (2026-12-08): SQL `016` live. UI `/logistica/equipos`.
- Fase C.2 team-scope (2026-12-08): `017a–d` aplicados en vivo (checklist 8/8). `is_crm_manager` solo admin; supervisor acotado por equipo.
- **Fase C equipos/supervisor — EN PAUSA (2026-12-09):** no eliminar código ni SQL (`016`/`017`, `/logistica/equipos`, `lib/logistics/teams.ts`). Operación actual = **vendedores individuales** sin jerarquía de supervisores. Retomar Fase C solo si en el futuro se agregan supervisores de campo; hasta entonces no invertir en equipos.
- Fase A RLS live (2026-12-08): `006` + `008` en Supabase; parche `008_patch_select_returning.sql`; verifies `006` (políticas) + `008` (comportamental) OK. Gap residual: listado `users` para supervisor (Fase C).
- Hub monitoreo `/logistica` Fase 1 (2026-12-05): home reorientado a supervisión — KPIs (hoy/7d/pendientes/fallidas/GPS/vendedores), Atención accionable, feed de reportes, outcomes, ranking, mapa preview. Componentes `MonitorKpiStrip` + `MonitorAlerts`. Sin designación aún (Fases 2–5).
- Visitas operativas `/logistica/visitas` (2026-12-05): alta/edición con establecimiento, outcome, notas y check-in GPS (`createSalesVisit` / `updateSalesVisit`). UI `FieldVisitForm`; vendor solo edita propias; deep-link `?customer=` desde ficha del mapa («Registrar visita»). Sin borrado ni fotos en este pase.
- Mapa de campo `/logistica/mapa` (2026-12-05): Leaflet + OpenStreetMap + **clusters** (`leaflet.markercluster`), filtros (locales/check-ins/precisión/zona), ficha rica (GPS, visitas, acciones). Asignar/Eliminar GPS, Registrar todos (`/api/logistica/geocode`). Precisión en `reference_note` (`geo:*`). Deps: `leaflet`, `leaflet.markercluster`. Cartera: 162/162.
- Nosotros → Valtrom: sim 3D con falla → extracción → instalación Valtrom → marcha óptima (explode 3D + panel de pasos + cambio gráfico); tarjeta al tamaño de Apolo/Overts. `v8-brand.html?brand=valtrom`, `about.tsx` (2026-11-30).
- Overts catálogo completo: 74 productos / 138 presentaciones; al filtrar Overts las 23 secciones salen en orden del JSON (`catalog_category`). `overts-catalog-order.ts` + sync `scripts/sync-overts-catalog.js` (2026-11-28).
- Amalie catálogo: 10 productos / 13 presentaciones, 7 categorías en orden del JSON. Sync `scripts/sync-amalie-catalog.js` + `amalie-catalog-order.ts` + `amalie-catalog-seed.ts` (2026-11-28).
- 3BSI recreado desde `productos_3bsi.json`: borra previos y carga 9 productos / 20 presentaciones en 8 secciones (DESENGRASANTES → … → REMOVEDOR DE OXIDO). `scripts/sync-3bsi-catalog.js` (2026-11-28).
- Admin `/admin/codigos-barras`: etiquetas térmicas B/N (40×30–70×50 mm). Imprimir ya, guardar HTML/PNG, o lotes en localStorage para imprimir después. `print-inventory-barcodes.ts`, `barcode-label-preview.tsx`, `codigos-barras/page.tsx` (2026-11-27).
- Agotado: modal «No disponible por el momento» (estilo catálogo, mejorado) con alternativas; Detalles/Consultar en tarjeta y quick view. No cotiza el agotado. `product-unavailable-panel.tsx`, `catalog-product-card.tsx`, `product-quick-view.tsx` (2026-11-25).
- Nosotros → Marcas aliadas: muro de logos desde marcas activas de Admin (excluye casa); logo_url con fallback canónico (2026-11-25). `components/about.tsx`, `lib/catalog/canonical-brands.ts`
- Completar Overts/Prestone 2026-11-27: insert-only desde `datos/catalogo_overts_prestone.json` (no reemplaza existentes); +24 altas (Overts 60, Prestone 31); sync de presentaciones faltantes con `--presentations-only`. Script `scripts/import_overts_prestone_catalog.js`
- Catálogo vivo: productos `cat-*` activos; limpieza hist. borró 680 `xlsx-*` + 23 `prod-*` (`scripts/cleanup_inactive_imports.js`)
- `short_description` / títulos de sección Excel: `getProductLineCategory` en `lib/product-grouping.ts`
- Playwright E2E 2026-11-14: 9 tests Chromium (smoke, drawer cotización, cookies, admin gate) — `e2e/`, puerto `3100` via `next start`, CI job `e2e`
- ESLint 2026-11-14: 0 errors / 0 warnings (unused, any→unknown/tipos, purity/static-components, caughtErrors `^_`)
- Hardening 2026-11-13: set-cookie valida sesión; remotePatterns Supabase; rate limit APIs; quotes RPC; catálogo activo paginado
- Legales 2026-11-12: `/cookies`, banner consentimiento, Analytics condicional, privacidad LOADP, checkbox en cotización/contacto
- Bajas 2026-11-12: roles editor/vendor en UI + SQL staff; seed proveedores; tests flujo quote/catálogo; flotantes móvil sin tapar hero
- Medias 2026-11-12: LCP priority/eager; dedupe carrusel destacados; CI lint bloqueante + eslint-config-next; modularización parcial admin/productos + products (`lib/admin/*`, `hooks/use-public-catalog.ts`, `lib/catalog/*`, `CatalogPager`, `SortableProductRow`)
- SEO: robots/sitemap, OG/Twitter, JSON-LD Organization, metadata por página — `app/robots.ts`, `app/sitemap.ts`, `app/layout.tsx`, `lib/site-url.ts` (2026-11-12)
- Catálogo público sin flash estático; skeleton hasta Supabase — `components/products.tsx` (2026-11-12)
- Gate `/admin` con sesión + role admin — `proxy.ts` (2026-11-12)
- Legales `/terminos` y `/privacidad` enlazados desde el footer (2026-11-12)
- Eslogan 2026-11-18 en el header de la tienda: «No te vendemos un producto, te damos experiencia.» — `components/header.tsx`
- Banners 2026-11-18: el alta exige solo la imagen; el carrusel es 2:1 con `object-contain` y sin Ken Burns. El velo sale solo si hay texto — `app/admin/banners/page.tsx`, `components/PromoCarousel.tsx`, `components/hero.tsx`
- Marcas 2026-11-18: cuadrícula de tarjetas en lugar de marquesina. Datos y orden siguen en `usePublicBrands` — `components/BrandsCarousel.tsx`, `components/brands-stage.module.css`
- Catálogo 2026-11-17: grilla 2 columnas en móvil, marco de foto uniforme, chips de marca con scroll — `components/products.tsx`, `lib/catalog/display.ts`, `e2e/catalog-visual.spec.ts`
- Alta de producto por familia (2026-11-17): el nombre sugiere familia, viscosidad o especificación, línea y presentación; un filtro no recibe SAE. Precio opcional en la columna `price`. `components/admin-product-form.tsx`, `lib/admin/product-heuristics.ts`, `app/admin/productos/page.tsx`
- Storefront home/productos/detalle/nosotros/contacto/cotización por código — `app/**`
- Admin módulos sidebar (productos, marcas, líneas, inventario, quotes, etc.) — `app/admin/**`. Tema del panel en `apolo-admin-theme` (claro, oscuro, sistema), aparte del tema de la tienda.
- Líneas de catálogo paginadas (8) con orden del menú — `app/admin/lineas/page.tsx`
- Alerta de bajo stock compartida (`isLowStock`) entre dashboard, `/admin/productos?stock=bajo` e `/admin/inventario`. El stock se escribe con `adjustStock` y solo cuenta si la fila vuelve confirmada
- Auth login + OAuth callback — `AdminLoginForm`, `app/auth/callback`
- API quotes / contact / chat / set-cookie — `app/api/**`
- SQL schema + RLS secure scripts — `supabase_*.sql`
- Biblioteca multimedia central (`/admin/biblioteca`) — Storage + `media_assets`, selector en productos, `gallery_urls` secundarias; SQL `supabase_media_library.sql`
- Memoria/docs Cursor — `docs/`, `.cursor/rules/`, `.cursor/memory/` (2026-11-07)
- Sync local → `origin/main` `4368cc6` (2026-11-09), fast-forward sin conflictos
- Ops local 2026-11-05 (previo al sync): seed catálogo, 144 imágenes en bucket `products`, RLS secure aplicado, dedupe de 5 productos, 437 placeholders, 23 `image_url` rotas limpiadas

- Home rediseño 2026-11-11: tokens gold, Oswald, vitrinas, bento parallax, footer CTA — `components/home/*`, `header.tsx`, `footer.tsx`, `app/globals.css`
- Home pulido 2026-11-11: Lenis (`components/smooth-scroll.tsx`), storefront no pisa `--primary`, catálogos magazine, vitrinas `layoutId` — `hero.tsx`, `category-models.tsx`, `product-row.tsx`
- Home 2026-11-11: protección sin HUD (Ken Burns + velo + sheen); vitrinas con autoplay/shine/glow — `protection-section.tsx`, `product-row.tsx`, `app/globals.css`
- Catálogo 2026-11-11: sticky búsqueda/filtros, paginación 24, viscosidad, quick view compacto (sin cambiar URL), relacionadas misma marca — `components/products.tsx`, `components/catalog/*`, `lib/product-related.ts`
- Diseño 2026-11-11: modo claro en blanco, rojo `#C90012`, grafito `#171A20`, gris y oro `#FFD000` (`html.light`). La estructura del inicio no cambia. El oscuro no cambia. Admin conserva `apolo-admin-theme`
- Home scroll 2026-11-11: entradas de ~64px, línea dorada y paralaje en hero, líneas, protección, vitrinas, bento, CTA y marcas — `components/home/scroll-reveal.tsx`, `hero.tsx`
- Home acabado 2026-11-11: stats fuera del slide, flotantes compactos, sin rayas gruesas — `hero.tsx`, `stats-bar.tsx`, `FloatingWhatsApp.tsx`, `FloatingQuoteButton.tsx`
- Vitrinas 2026-11-11: vendidos, populares y recomendados en un escenario de tres tarjetas — `components/home/featured-showcase.tsx`

## Deferred / paused
- **Fase C equipos + supervisor (pausado 2026-12-09)** — código y SQL se conservan archivados en el repo. Hoy no hay flujo de equipos: admin opera; vendedores van solos. Reactivar si aparecen supervisores reales. Nav oculta Equipos (Sprint 03 T1).

## Planned
- **Cartera filtrada por zona (2026-12-09)** — en `/logistica/zonas` siempre se ven todos los locales con GPS; en `/logistica/cartera` solo se pueden añadir locales dentro del polígono del vendedor.
- **Sprint 03 cierre 100% + H + post-cierre A–E (2026-12-09)** — L1 hub; reportes Recharts; evidencias/offline; checklist piloto; H reparto; auditoría `/visitas/[id]`; presencia 100 m + selfie (SQL 020). Docs: `SPRINT-03-CIERRE-100.md`, `SPRINT-02`, `VISIT-PRESENCE.md`, `FASE-H-REPARTO.md`.
- **Zonas: pines al trazar + delete real (2026-12-09)** — `/logistica/zonas` muestra todos los establecimientos con GPS al dibujar; eliminar zona = DELETE + cascade de assignments (cartera intacta).
- **Auditoría + presencia + reportes + móvil (2026-12-09)** — A/B/C/D web + móvil: mapa CTA Registrar; geocerca 100 m + «sin verificación»; selfie check-in obligatoria; SQL `020_visit_presence_selfie.sql`. Doc: `VISIT-PRESENCE.md`.
- **UX móvil ruta/clientes/visita (2026-12-09)** — Ruta de hoy → `/mapa?cliente=` (no editar); Clientes → mapa + Editar/Navegar; OSRM `alternatives` elige la más corta + ETA; `VisitForm` con `?cliente=` fija el local (sin selector de otros) + resultados claros + fotos/cola offline.
- **Navegación in-app móvil (2026-12-09)** — `Navegar` abre `/mapa/navegar` (Leaflet + polilínea OSRM); Google Maps queda secundario. No es RN Maps (stack Vite/Capacitor).
- **Rutas ≠ cartera ≠ ruta de hoy (2026-12-09)** — `/logistica/rutas` solo geometría/supervisión (sin “Elegir locales”); cartera en `/logistica/cartera`; móvil `fetchTodayRoute` = cartera ∩ polígono (`pointInPolygon`). Docs: SPRINT-02 + VISION.
- **M2 visitas móvil + L1 + R1 lectura (2026-12-09)** — móvil: check-in/checkout/evidencias + historial sync; hub CTAs a mapa/pedidos/cartera; `/logistica/reparto` lectura de `delivery_routes`.
- **Cartera vendedores `/logistica/cartera` (2026-12-09)** — paso 3: admin/supervisor asigna/quita locales en `customer_assignments`; nav + link desde Vendedores; móvil ya filtra por assignments.
- **Pedidos/salidas en hub logística (2026-12-08)** — sin deep-link a admin: detalle inline en feed, `/logistica/pedidos`, salidas por cliente `/logistica/salidas` + ficha establecimiento; picking anota cliente y `refType=order`; leyenda de colores en mapa.
- **Pedido multi-línea + picking almacén (2026-12-08)** — móvil carrito varios productos; `warehouse_id` default al crear; picking auto-asigna almacén si faltaba; ficha establecimientos muestra productos pedidos.
- **Sprint móvil paso 2 / M1 (2026-12-08)** — pedido campo: móvil `/pedidos/nuevo` → `orders`+líneas con marcador `[movil_campo]`; feed + alerta en `/logistica` (`FieldOrdersFeed`). WHO-24.
- **Establecimientos UI señales (2026-12-08)** — lista mapa + `/logistica/establecimientos`: miniatura foto, borde/badge verde (alta móvil), ámbar (pedido ≤7d), expandir fachada+referencia. WHO-23.
- **Sprint móvil paso 1 / M3 (2026-12-08)** — alta establecimiento en móvil: `/clientes/nuevo`, fotos fachada+referencia obligatorias, GPS → `customers` + assignment + `customer_locations` + `customer-photos`. WHO-22.
- **Sprint móvil plan**: orden 1→2→3 en `logistica/docs/SPRINT-02-MOVIL-CAMPO.md`. Mapa/zona/traza ya resueltos. Reparto después. M2 visitas F.1 después del bloque.
- Sprint 01 P0 cerrado (commit `bd55731`): zonas Z1–Z6 + G0.
- Sprint 02 G1–G3 (2026-12-08): opt-in GPS móvil + traza/posición en mapa + «Ver seguimiento» = `/logistica/mapa?vendedor=` (misma capa, panel señal, fitBounds a traza). WHO-21.
- Tras bloque móvil 1–3: M2 visitas F.1; L1 hub solo monitoreo; R1 reparto (OK explícito).
- Aplicar `supabase_staff_roles.sql` en el proyecto Supabase
- Seguir extrayendo UI de `products.tsx` (Sidebar/ProductCard) y resto de admin monolítico
- Ampliar E2E con credenciales staff (opcional, secrets)
## Deprecated
- APIs MySQL de productos — eliminadas en commit `6569cfc`
