---
name: "APOLO LOGÍSTICA — Sistema de Diseño"
description: "Sistema de diseño empresarial para la plataforma de logística comercial y supervisión en campo de Apolo Lubricantes."
---

## Overview

APOLO LOGÍSTICA es una plataforma SaaS empresarial de gestión y supervisión comercial para Apolo Lubricantes, diseñada con la precisión operativa de centros de control como Samsara, Onfleet y Motive. El lenguaje visual combina **autoridad corporativa** y **claridad operativa**: azul marino profundo como ancla estructural, rojo Apolo reservado estrictamente para acciones primarias y énfasis crítico, y superficies neutras de alto contraste para lectura rápida de mapas, telemetría GPS y tablas comerciales.

La interfaz prioriza la densidad informativa limpia, la jerarquía tipográfica tabular para métricas y horarios, y una distinción semántica inequívoca entre estados en vivo, pendientes, exitosos y alertas.

## Colors

La paleta parte de dos colores de marca —**Azul Marino Profundo** (`#0B1F3A`) y **Rojo Apolo** (`#BB001D`)— sobre superficies neutras frías (`#FBF9FB` y `#FFFFFF`) para maximizar la legibilidad de datos logísticos y mapas geográficos.

- **Primary (`#0B1F3A`):** Estructura de navegación, encabezados de control, barras laterales y estados activos de sistema.
- **Secondary / Rojo Apolo (`#BB001D`):** Botones de acción principal, indicadores de foco crítico y acentos de marca.
- **Success (`#15803D`):** Visitas completadas, cumplimiento de ruta en objetivo y vendedores activos en línea.
- **Warning (`#B45309`):** Visitas pendientes, retrasos en ruta, alertas operativas y requerimientos de validación.
- **Error (`#BA1A1A`):** Visitas fallidas, desviaciones graves y pérdida de señal GPS.

```yaml
colors:
  apolo-navy: "#0B1F3A"
  apolo-red: "#BB001D"
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  light:
    primary: "#0B1F3A"
    on-primary: "#FFFFFF"
    primary-container: "#D6E3FF"
    on-primary-container: "#071C36"
    secondary: "#BB001D"
    on-secondary: "#FFFFFF"
    secondary-container: "#FFDAD7"
    on-secondary-container: "#68000B"
    tertiary: "#364764"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#ECF1FF"
    on-tertiary-container: "#1F314D"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F5F6F8"
    on-background: "#1B1B1E"
    surface: "#F5F6F8"
    surface-dim: "#DBD9DC"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F8FAFC"
    surface-container: "#EFF1F5"
    surface-container-high: "#E4E7EC"
    surface-container-highest: "#D8DCE3"
    on-surface: "#1B1B1E"
    surface-variant: "#E1E2EA"
    on-surface-variant: "#44474D"
    outline: "#75777E"
    outline-variant: "#C4C6CE"
    inverse-surface: "#0B1F3A"
    inverse-on-surface: "#F2F0F3"
    inverse-primary: "#B5C7EA"
    shadow: "#000000"
    scrim: "#000000"
  dark:
    primary: "#B5C7EA"
    on-primary: "#1F314D"
    primary-container: "#0B1F3A"
    on-primary-container: "#D6E3FF"
    secondary: "#FFB3AE"
    on-secondary: "#68000B"
    secondary-container: "#BB001D"
    on-secondary-container: "#FFDAD7"
    tertiary: "#9AACCE"
    on-tertiary: "#1F314D"
    tertiary-container: "#364764"
    on-tertiary-container: "#ECF1FF"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#0D1117"
    on-background: "#E4E2E5"
    surface: "#0D1117"
    surface-dim: "#0D1117"
    surface-bright: "#292A2C"
    surface-container-lowest: "#080B0F"
    surface-container-low: "#151B24"
    surface-container: "#1B222D"
    surface-container-high: "#232B38"
    surface-container-highest: "#2C3646"
    on-surface: "#E4E2E5"
    surface-variant: "#44474D"
    on-surface-variant: "#C4C6CE"
    outline: "#8E9098"
    outline-variant: "#44474D"
    inverse-surface: "#E4E2E5"
    inverse-on-surface: "#1B1B1E"
    inverse-primary: "#0B1F3A"
    shadow: "#000000"
    scrim: "#000000"
```

## Typography

El sistema utiliza **Red Hat Text** para titulares y encabezados de módulo, **Radio Canada Big** para cuerpo, etiquetas y tablas operativas, y **Fira Code** para coordenadas GPS, códigos de ruta, placas y marcas temporales. Toda cifra numérica en KPIs, porcentajes y tablas debe utilizar `tabular-nums`.

Icons: Lucide

```yaml
typography:
  display-lg:
    fontFamily: "Red Hat Text"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Red Hat Text"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Red Hat Text"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Red Hat Text"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Red Hat Text"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-md:
    fontFamily: "Radio Canada Big"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Radio Canada Big"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Radio Canada Big"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Radio Canada Big"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-sm:
    fontFamily: "Fira Code"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

En escritorio (`>=1280px`), la plataforma utiliza un shell de aplicación con sidebar fijo izquierdo (`248px`) y área principal fluida en grilla de 12 columnas con canaletas de `16px` y márgenes de `24px`. En móvil (`390px`), el sidebar colapsa y la navegación principal pasa a una barra inferior fija de 5 accesos clave con acciones alcanzables con una mano. La escala base es estrictamente de `4px` / `8px`.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

Se adopta un enfoque de **capas tonales y bordes sutiles** (`outline-variant`) sobre superficies blancas (`surface-container-lowest`) asentadas en un lienzo neutro (`surface`). No se utilizan sombras pesadas ni efectos de desenfoque (`backdrop-blur`) sobre tarjetas de datos; las sombras suaves se reservan únicamente para menús desplegables, tooltips y modales.

## Shapes

Radios geométricos contenidos y profesionales, propios de software logístico y financiero: `8px` para tarjetas y contenedores, `6px` para botones e inputs, y `9999px` únicamente para píldoras de estado y avatares.

```yaml
rounded:
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 12px
  xl: 16px
  full: 9999px
```

## Motion & Micro-interaction

Las transiciones son rápidas, mecánicas y discretas. Los cambios de estado en botones y filas de tabla responden en `120ms`, mientras que la apertura de paneles laterales o modales toma `220ms` con desaceleración suave. No se utilizan animaciones decorativas continuas ni pulsos sin significado operativo.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tono:** Directo, operativo y preciso en español latinoamericano corporativo. Sin adjetivos promocionales ni lenguaje coloquial.
- **Capitalización:** Tipo oración (*Sentence case*) en encabezados, botones, etiquetas y menús.
- **Terminología:** Usar consistentemente *Vendedor*, *Establecimiento*, *Visita*, *Ruta comercial*, *Incidencia* y *Sucursal / Zona*. Distinguir explícitamente *Ubicación en vivo* de *Última ubicación conocida* e *Historial de recorrido*.
- **Acciones:** Verbos claros orientados a resultado (*Programar visita*, *Asignar ruta*, *Validar visita*, *Exportar reporte*).
- **Datos y formatos:** Fechas en formato `DD/MM/YYYY`, horas en `HH:mm` (24h), distancias en `km`, porcentajes con 1 decimal cuando aplique (`87.4%`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
