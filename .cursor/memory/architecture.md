# Architecture

## System Design
Monolito Next.js: UI pública + `/admin`; datos/auth en Supabase; side effects en Route Handlers (Resend, OpenAI, cookies, quotes).

## Services
| Service | Purpose | Path / entry |
|---------|---------|--------------|
| Storefront | Catálogo y marketing | `app/page.tsx`, `app/productos`, etc. |
| Admin | CRUD ops | `app/admin/**` |
| API | Quotes/contact/chat/auth cookies | `app/api/**` |
| Supabase | DB/Auth/Storage/Realtime | `lib/supabase-*.ts` |
| Proxy gate | Cookie check `/admin` | `proxy.ts` |

## Modules
| Module | Responsibility | Key files |
|--------|----------------|-----------|
| Campo vendedor | App Capacitor aparte | `mobile/` (`com.apolo.vendedor`, :5173) |
| Campo repartidor | Fork Capacitor de vendedor | `mobile-reparto/` (`com.apolo.repartidor`, :5174); hub `/logistica/reparto` |
| Quotes UI | Carrito cotización | `lib/quote-context.tsx`, `QuoteDrawer` |
| Business settings | Branding/contacto live | `lib/realtime-context.tsx` |
| Validations | Zod | `lib/validations/*` |
| Schema | SQL | `supabase_*.sql` |
| Ops scripts | Bootstrap/RLS/seed/migrate | `scripts/` |

## Integrations
- Supabase Auth/DB/Storage; Resend; OpenAI; Vercel Analytics; Google OAuth (vía Supabase)
- Entorno local (`.env.local`): Supabase + OpenAI presentes. Contacto exige `RESEND_API_KEY` (aún no configurada). `GMAIL_*` quedó sin uso.

## Dependencies
- Runtime: next, react, supabase, zod, resend, radix/shadcn, recharts, dnd-kit, motion, lenis, styled-components, embla
- 3D actual: Google `model-viewer` (CDN) vía `ModelViewer3D` + CSS 3D en `Carousel3D` — sin Three/R3F aún
- Dev: vitest, tailwind 4, pg, typescript, playwright
- External APIs: OpenAI, Resend, Supabase

## Creative Studio
- Reglas en `.cursor/rules/`: creative-direction, ui-ux-design-system, premium-web-design, responsive-mobile-first, motion-design, threejs-webgl, frontend-architecture-studio, performance-optimization, accessibility, visual-quality-assurance
- Storefront motion: `components/home/*`, `smooth-scroll`, `public-atmosphere`
- No instalar GSAP/Three/Lottie sin necesidad demostrada y OK explícito
