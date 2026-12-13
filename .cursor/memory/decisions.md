# Decisions

## [DEC-019] Cierre de parada solo con ruta en curso y jornada hecha
- **Date**: 2026-12-12
- **Choice**: `closeDeliveryStop` exige `delivery_routes.status = en_curso`. Si existen las columnas del SQL `025`, también exige recojo confirmado y transporte registrado. La app prioriza la ruta de hoy si está `planificada` o `en_curso`; si no, muestra la última abierta y oculta «Entregar» / «Abrir» hasta completar esos pasos.
- **Reason**: El bloqueo vivía solo en el cliente: una parada se cerró antes de iniciar la ruta, y una ruta `en_curso` de otro día desaparecía de la app.
- **Trade-offs**: Un gestor tampoco puede cerrar la parada por API antes de iniciar la ruta y de la jornada. Sin SQL `025` solo se exige `en_curso`.
- **Files affected**: `lib/logistics/delivery-close.ts`, `app/api/logistica/delivery/close/route.ts`, `mobile-reparto/src/services/delivery.ts`, `mobile-reparto/src/features/delivery/DeliveryPage.tsx`

## [DEC-018] Entrega solo en radio + stock al cerrar POD
- **Date**: 2026-12-10
- **Choice**: Geocerca ~120 m en app repartidor; cierre vía `/api/logistica/delivery/close` (Bearer) con service role para descontar stock (`delivery_salida`). Si ya hubo picking completado, no se vuelve a descontar. Hub `/logistica/reparto` muestra POD (hora, cobro, fotos) + pestaña Rebotes.
- **Reason**: Evitar registro remoto; alinear inventario admin/logística con entrega real
- **Trade-offs**: Requiere GPS destino; API Next accesible desde Vite (`VITE_LOGISTICA_API_URL`)
- **Files affected**: `mobile-reparto/**`, `app/api/logistica/delivery/close`, `lib/logistics/delivery-*.ts`, `024_delivery_geofence_stock.sql`, `app/logistica/reparto/page.tsx`

## [DEC-017] App repartidor = fork de mobile/, no nueva desde cero
- **Date**: 2026-12-09
- **Choice**: `mobile-reparto/` (Capacitor `com.apolo.repartidor`) copiado de `mobile/`; `mobile/` se mantiene intacto
- **Reason**: Reutilizar auth/shell/mapa; separar identidad y superficie de vendedor vs reparto
- **Alternatives**: App greenfield; modo rol dentro de la misma app
- **Trade-offs**: Dos proyectos a mantener; sync de patrones UI a mano
- **Files affected**: `mobile-reparto/**`, `logistica/sql/021*.sql`, `lib/logistics/routes.ts`

## [DEC-016] Identidad Git: whoami-next-code
- **Date**: 2026-12-08
- **Choice**: Commits y pushes de este repo siempre como `whoami-next-code` (`whoami-next-code@users.noreply.github.com`)
- **Reason**: Pedido explícito del usuario; no usar `luisfer1110`
- **Trade-offs**: El push requiere credencial GCM/token de esa cuenta; commits ya publicados con otra identidad no se reescriben solos
- **Files affected**: `.git/config` (local `user.*`), `.cursor/rules/git-identity.mdc`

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

## [DEC-015] Orden sprint móvil: alta → pedido+aviso → cartera
- **Date**: 2026-12-08
- **Choice**: Bloque móvil en orden: (1) alta con fotos obligatorias → mapa logística; (2) pedido + aviso `/logistica` (opción admin); (3) cartera de la zona. Paso 1 implementado en móvil (`createFieldEstablishment` + `/clientes/nuevo`). Doc: `SPRINT-02-MOVIL-CAMPO.md`.
- **Reason**: Acuerdo explícito del usuario; captura de locales y pedidos de campo antes de visitas F.1 y reparto.
- **Alternatives**: M1/M2 primero sin alta; dump automático de locales de la zona.
- **Trade-offs**: M3 adelantada; M2 después del bloque 1–3.
- **Files affected**: `mobile/src/features/customers/NewCustomerPage.tsx`, `mobile/src/services/establishment.ts`, `logistica/docs/SPRINT-02-MOVIL-CAMPO.md`

## [DEC-014] Logística = solo monitoreo; móvil = operación de campo (zona ≠ cartera)
- **Date**: 2026-12-08
- **Choice**:
  1. `/logistica` (admin/supervisor): **centro de monitoreo en vivo** — pedidos por establecimiento, mapa con locales, **recorrido completo del vendedor** (traza calle a calle, no solo pins de visitas), establecimientos visitados. Reparto fuera de alcance por ahora.
  2. App móvil (vendedor): **operación** — opuesta a logística. Alta de establecimientos nuevos, visitas y pedidos solo de lo asignado. **No** lista todos los locales de una zona.
  3. **Zona** = polígono/cobertura geográfica (calles a cubrir) que admin/supervisor dibuja y asigna. **Cartera** = establecimientos concretos asignados para visitar. Zona no implica ver todos los locales dentro.
  4. Mapas: no limitarse a OSM básico; se pueden añadir capas/plugins (tracking, polilíneas, geofence) según haga falta.
- **Reason**: Clarificación explícita del usuario; evita fuga de cartera por zona y fija el producto “comando vs campo”.
- **Alternatives**: Mostrar todos los customers de una zone al vendor; tracking solo por puntos de visita.
- **Trade-offs**: Requiere `gps_pings`/traza + polígonos de zona + UI móvil reorientada; parte del hub actual (alta visitas en web) pasa a ser secundaria o solo supervisión.
- **Files affected**: `app/logistica/**`, `mobile/**`, futuro SQL zona/gps (Fase G + modelo zona)

## [DEC-013] Fase C en dos pasos (equipos primero, luego scope RLS)
- **Date**: 2026-12-08
- **Choice**: C.1 teams; C.2 redefine `is_crm_manager`/`is_orders_manager` a **solo admin**; supervisor acotado con `staff_supervises_user` + `seller_can_access_customer` por equipo. Un solo admin (`apoloimportlu11`).
- **Reason**: Supervisor global era inseguro; admin único no necesita peer supervisors globales
- **Alternatives**: Mantener `is_crm_manager` con OR team-scoped (más confuso)
- **Trade-offs**: Supervisor sin membresía pierde CRM hasta asignarlo a un equipo
- **Files affected**: `logistica/sql/016_*.sql`, `017_team_scope_rls.sql`, `app/logistica/equipos`, `lib/logistics/teams.ts`

## [DEC-012] Fase A RLS: no reaplicar 006/008 (ya live)
- **Date**: 2026-12-08
- **Choice**: Dar por aplicado el cierre RLS de campo (`006` + `008` customers) tras introspección live; no re-ejecutar migraciones salvo fallo de verify.
- **Reason**: Políticas, triggers, RPC e índice coinciden con el SQL del repo (checklist 21/21).
- **Alternatives**: Reaplicar idempotente «por si acaso»
- **Trade-offs**: Gap restante: `users` no deja listar personal a supervisor (Fase C). Verifies `006`/`008` OK tras parche SELECT RETURNING.
- **Files affected**: `logistica/sql/006_*.sql`, `logistica/sql/008_*.sql`, `logistica/docs/FASE-A-*`
