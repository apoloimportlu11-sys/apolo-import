# Decisions

## [DEC-001] Supabase como backend de datos/auth
- **Date**: 2026 (migración commits `6569cfc`, `0634990`)
- **Choice**: Postgres/Auth/Storage Supabase; drop MySQL product APIs
- **Reason**: Stack unificado con RLS y SSR cookies
- **Alternatives**: MySQL legacy + APIs propias
- **Trade-offs**: Dependencia de políticas RLS correctas en prod
- **Files affected**: `lib/supabase-*.ts`, `supabase_*.sql`, `scripts/migrate_mysql_to_supabase.js`

## [DEC-002] products.id como text
- **Date**: ver `supabase_products_alter.sql`
- **Choice**: PK texto (`prod-...`) en lugar de uuid
- **Reason**: Compatibilidad con IDs de la app/migración
- **Alternatives**: uuid nativo
- **Trade-offs**: FKs y tipos deben ser text consistentemente
- **Files affected**: `supabase_products_alter.sql`, admin productos

## [DEC-003] CMS parcial en tabla pages
- **Date**: uso actual en lib helpers
- **Choice**: Persistir banners/carruseles/líneas/festivo vía `pages` content
- **Reason**: Flexibilidad sin tablas extra por feature UI
- **Alternatives**: tablas dedicadas por entidad
- **Trade-offs**: Contratos JSON implícitos en helpers
- **Files affected**: `lib/banners-data.ts`, `lib/carousel-items.ts`, `lib/product-line-groups.ts`, `lib/festive-theme.ts`

## [DEC-004] Memoria Cursor en docs + rules + .cursor/memory
- **Date**: 2026-11-07
- **Choice**: Documentación técnica en `docs/`; reglas `.mdc`; memoria corta en `.cursor/memory/`
- **Reason**: Reducir re-análisis y tokens en sesiones nuevas
- **Alternatives**: Solo README
- **Trade-offs**: Hay que mantener docs al día
- **Files affected**: `AGENTS.md`, `docs/*`, `.cursor/**`

## [DEC-006] Códigos de barras sin dependencia npm
- **Date**: 2026-11-26 (ampliado 2026-11-27)
- **Choice**: Generador CODE128B SVG propio + ventana de impresión HTML + apartado admin con plantillas por marca
- **Reason**: Imprimir inventario desde admin sin añadir paquetes ni CDN; personalizar Apolo/Overts/Valtrom
- **Alternatives**: JsBarcode/bwip-js npm, servicio externo
- **Trade-offs**: Solo CODE128B (ASCII imprimible); valor = slug del producto
- **Files affected**: `lib/admin/barcode-code128.ts`, `lib/admin/print-inventory-barcodes.ts`, `app/admin/codigos-barras/page.tsx`, `components/AdminSidebar.tsx`

## [DEC-005] Sync 2026-11-09 por fast-forward
- **Date**: 2026-11-09
- **Choice**: `git pull --ff-only` de `0634990` a `4368cc6`. No se reintrodujo Nodemailer.
- **Reason**: local iba 0 adelante / 2 atrás; el remoto ya reemplazó Gmail por Resend
- **Alternatives**: merge con memoria local sin trackear, o restaurar SMTP
- **Trade-offs**: el formulario de contacto local falla hasta configurar `RESEND_API_KEY`
- **Files affected**: árbol completo del pull; `.env.local` no se tocó

## [DEC-007] Cursor Creative Studio (reglas permanentes)
- **Date**: 2026-12-03
- **Choice**: 10 reglas `.mdc` de diseño/motion/3D/a11y/perf + sync menor de `frontend.mdc` (tokens light reales + Oswald). Sin rediseño de UI ni deps nuevas.
- **Reason**: Operar el IDE como estudio premium Awwwards-ready respetando stack Apolo
- **Alternatives**: Un solo mega-rule; skill solo personal sin project rules
- **Trade-offs**: Más contexto en prompts de UI; reglas existentes de producto/DB intactas
- **Files affected**: `.cursor/rules/*-*.mdc` studio, `frontend.mdc`, memoria

## [DEC-008] Apolo Logística Vendedor — DESIGN FIRST v2
- **Date**: 2026-12-03
- **Choice**: Paquete `design/apolo-logistica-vendedor/` como fuente de verdad; **no más parches visuales en `mobile/`** hasta aprobación explícita del paquete.
- **Reason**: Calidad SaaS empresarial; evitar rediseño improvisado por prompts
- **Alternatives**: Seguir iterando en código (rechazado)
- **Trade-offs**: Implementación pausada; prototipo HTML + docs como entregables
- **Files affected**: `design/apolo-logistica-vendedor/**` (solo diseño)
- **Superseded**: 2026-12-03 — paquetes antiguos borrados; nueva plantilla en `design/plantilla/`

## [DEC-009] Limpieza de diseños antiguos del módulo Vendedor
- **Date**: 2026-12-03
- **Choice**: Eliminar `design/apolo-vendedor` y `design/apolo-logistica-vendedor`; dejar `design/plantilla/` vacía para la nueva entrega HTML/MD/JSON.
- **Reason**: El usuario aporta plantilla nueva; evitar confusión con prototipos viejos
- **Alternatives**: Archivar en otra carpeta
- **Trade-offs**: Se pierde el prototipo HTML previo (recuperable solo por git/historial si existía commit)
- **Files affected**: `design/**`

## [DEC-010] Implementar plantilla visual en mobile/
- **Date**: 2026-12-03
- **Choice**: Portar `design/plantilla/` a React/Vite: tokens `ap-*`, Manrope+Inter, nav 5 tabs, pantallas con datos reales/honestos (sin métricas inventadas de visitas/pedidos).
- **Reason**: Aprobación explícita del usuario; handoff OpenDesign como contrato visual
- **Alternatives**: Seguir con parches Tailwind ad hoc
- **Trade-offs**: Catálogo/carrito de pedidos queda empty hasta sync de productos; GPS ilustrativo
- **Files affected**: `mobile/src/**`, `@fontsource/manrope`

## [DEC-011] `/logistica` = hub de monitoreo y designación
- **Date**: 2026-12-05
- **Choice**: El home `/logistica` (y el panel de rol admin/supervisor) es **monitoreo + asignación**: reportes de visitas/ventas, designar rutas a vendedores, cartera de establecimientos, repartidores. No es la herramienta primaria de check-in de campo del vendedor.
- **Reason**: Separar operación de campo (app/móvil o flujos vendor) del centro de control logístico.
- **Alternatives**: Mezclar alta de visitas de campo y monitoreo en el mismo hub (estado actual parcial).
- **Trade-offs**: Algunas pantallas actuales (p. ej. visitas operativas con alta GPS) pueden quedar como transición o moverse a rol vendor/móvil; el dashboard debe pivotar a KPIs, colas de reportes y acciones de asignación.
- **Files affected**: `app/logistica/**`, `components/logistica/**` (evolución futura)
- **Fases**: 1 monitoreo (hecho) → 2 rutas → 3 cartera → 4 campo vendor aparte → 5 repartidores
