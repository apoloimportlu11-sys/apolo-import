import { code128Svg, drawCode128ToCanvas } from "@/lib/admin/barcode-code128";
import {
  brandMarkIconSvg,
  getBrandMarkDef,
  type BrandMarkKey,
} from "@/lib/admin/barcode-brand-marks";
import { drawQrToCanvas, qrDataUrl, qrSvg } from "@/lib/admin/label-qr";
import {
  matchOfficialBrand,
  OFFICIAL_BRAND_LOGOS,
  type OfficialBrandKey,
} from "@/lib/catalog/display";
/** DPI típico de BIENEX / Niimbot / Phomemo. */
export const THERMAL_LABEL_DPI = 203;

/** QR es mucho más fiable que Code128 en sticker 40×20 mm. */
export type BarcodeSymbology = "qr" | "code128";

/** Dominio fijo de las fichas en el QR (cliente abre esta web). */
export const BARCODE_PUBLIC_SITE_URL = "https://apolo-import.vercel.app";

/** Base pública para QR de cliente. */
export function getBarcodeSiteUrl(): string {
  return BARCODE_PUBLIC_SITE_URL.replace(/\/$/, "");
}

/**
 * URL pública del producto (cliente → ficha; admin la resuelve para inventario).
 * Preferimos `id` estable para que el admin siempre lo encuentre.
 */
export function productPublicUrl(item: InventoryBarcodeItem): string {
  const pathId = String(item.id || item.slug || "")
    .trim()
    .replace(/^\/+/, "");
  return `${getBarcodeSiteUrl()}/productos/${encodeURIComponent(pathId)}`;
}

/** Contenido del símbolo: QR → URL web; Code128 → código interno corto. */
export function barcodePayload(
  item: InventoryBarcodeItem,
  symbology: BarcodeSymbology = "qr"
): string {
  if (symbology === "qr") return productPublicUrl(item);
  return barcodeValue(item);
}

export type InventoryBarcodeItem = {
  id: string;
  name: string;
  slug: string;
  brand?: string | null;
  presentation?: string | null;
  viscosity?: string | null;
  stock?: number | null;
  price?: number | null;
  is_active?: boolean;
};

/** Plantillas de marca en blanco/negro (impresora térmica portátil). */
export type BarcodeLabelTheme = "auto" | "neutral" | OfficialBrandKey;

/** 40×20 mm = sticker 4×2 cm (impresora térmica). */
export type LabelSizeId = "40x20" | "40x30" | "50x30" | "60x40" | "70x50";

export type LabelSize = {
  id: LabelSizeId;
  label: string;
  widthMm: number;
  heightMm: number;
};

export const LABEL_SIZES: LabelSize[] = [
  { id: "40x20", label: "40 × 20 mm · BIENEX 4×2 cm", widthMm: 40, heightMm: 20 },
  { id: "40x30", label: "40 × 30 mm", widthMm: 40, heightMm: 30 },
  { id: "50x30", label: "50 × 30 mm", widthMm: 50, heightMm: 30 },
  { id: "60x40", label: "60 × 40 mm", widthMm: 60, heightMm: 40 },
  { id: "70x50", label: "70 × 50 mm", widthMm: 70, heightMm: 50 },
];

export function labelPixelSize(size: LabelSize, dpi = THERMAL_LABEL_DPI) {
  return {
    width: Math.max(1, Math.round((size.widthMm / 25.4) * dpi)),
    height: Math.max(1, Math.round((size.heightMm / 25.4) * dpi)),
    dpi,
  };
}

export type BarcodePrintOptions = {
  theme?: BarcodeLabelTheme;
  /** Tamaño del rollo de la impresora portátil. */
  labelSize?: LabelSizeId;
  /** Por defecto QR (recomendado para BIENEX 40×20). */
  symbology?: BarcodeSymbology;
  showPrice?: boolean;
  showStock?: boolean;
  showSkuText?: boolean;
  showBrandMark?: boolean;
  copies?: number;
};

type BrandMark = {
  key: BrandMarkKey;
  label: string;
  /** Prefijo corto B/N para distinguir marca sin color. */
  mark: string;
};

function houseMark(key: OfficialBrandKey): BrandMark {
  const def = getBrandMarkDef(key);
  return { key: def.key, label: def.label, mark: def.wordmark };
}

const NEUTRAL_MARK: BrandMark = (() => {
  const def = getBrandMarkDef("neutral");
  return { key: def.key, label: def.label, mark: def.wordmark };
})();

/** Normaliza un código leído (pistola) para comparar con slug/id. */
export function normalizeScanCode(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  // QR dual: conservar URL intacta (catálogo ?bc=… o ficha vieja /productos/…).
  if (
    /^https?:\/\//i.test(trimmed) ||
    /\/productos/i.test(trimmed) ||
    /[?&#]bc=/i.test(trimmed)
  ) {
    return trimmed.replace(/\s+/g, "");
  }
  return trimmed.toUpperCase().replace(/\s+/g, "-");
}

function brandPrefix(item: InventoryBarcodeItem): string {
  const brand = matchOfficialBrand(item.brand);
  if (brand === "apolo") return "APO";
  if (brand === "overts") return "OVT";
  if (brand === "valtrom") return "VLT";
  return "PRD";
}

function productIdToken(item: InventoryBarcodeItem): string {
  return String(item.id || "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
}

/**
 * Código único por producto (QR-friendly).
 * Formato: APO-{idCompleto} — evita choques entre productos de la misma marca.
 */
export function barcodeValue(item: InventoryBarcodeItem): string {
  const prefix = brandPrefix(item);
  const idClean = productIdToken(item);
  if (idClean.length >= 8) return `${prefix}-${idClean}`;

  const slugClean = String(item.slug || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 16);
  if (slugClean) return `${prefix}-${slugClean}-${String(item.id || "").slice(0, 8).toUpperCase()}`;
  return `${prefix}-UNKNOWN`;
}

/** Formato corto anterior (solo para etiquetas viejas ya impresas). */
export function legacyBarcodeValue(item: InventoryBarcodeItem): string {
  const brand = matchOfficialBrand(item.brand);
  const prefix =
    brand === "apolo" ? "A" : brand === "overts" ? "O" : brand === "valtrom" ? "V" : "P";
  const idClean = productIdToken(item);
  if (idClean.length >= 6) return `${prefix}${idClean.slice(-8)}`;
  return `${prefix}000000`;
}

function compactCode(value: string): string {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** Claves exactas de lookup (sin coincidencias parciales ambiguas). */
export function barcodeLookupKeys(item: InventoryBarcodeItem): string[] {
  const keys = new Set<string>();
  keys.add(barcodeValue(item));
  keys.add(legacyBarcodeValue(item));
  const id = productIdToken(item);
  if (id) keys.add(id);
  keys.add(String(item.id || "").trim().toUpperCase());
  return [...keys].filter(Boolean);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatPrice(price?: number | null): string {
  if (price == null || Number.isNaN(Number(price))) return "";
  try {
    return new Intl.NumberFormat("es-PE", {
      style: "currency",
      currency: "PEN",
      maximumFractionDigits: 2,
    }).format(Number(price));
  } catch {
    return `S/ ${Number(price).toFixed(2)}`;
  }
}

export function resolveBrandMark(
  item: InventoryBarcodeItem,
  theme: BarcodeLabelTheme = "auto"
): BrandMark {
  if (theme === "neutral") return NEUTRAL_MARK;
  if (theme === "apolo" || theme === "overts" || theme === "valtrom") {
    return houseMark(theme);
  }
  const key = matchOfficialBrand(item.brand);
  if (key) return houseMark(key);
  const brand = (item.brand || "Apolo Import").trim() || "Apolo Import";
  return {
    key: "neutral",
    label: brand,
    mark: brand.toUpperCase().slice(0, 18),
  };
}

export function getLabelSize(id: LabelSizeId = "40x20"): LabelSize {
  return LABEL_SIZES.find((s) => s.id === id) || LABEL_SIZES[0];
}

/** Extrae id/slug del escaneo: `?bc=`, ficha vieja `/productos/{id}`, etc. */
export function parseProductRefFromScan(scanned: string): string | null {
  const raw = String(scanned || "").trim();
  if (!raw) return null;

  const decodeRef = (value: string) => {
    try {
      return decodeURIComponent(value).trim();
    } catch {
      return value.trim();
    }
  };

  // QR actual: /productos?bc={id} (cliente abre catálogo; admin usa bc)
  const bcMatch = raw.match(/[?&#]bc=([^&#\s]+)/i);
  if (bcMatch?.[1]) return decodeRef(bcMatch[1]);

  // Más robusto que URL(): sirve aunque el lector recorte el inicio del host.
  const pathMatch = raw.match(/\/productos\/([^/?#\s]+)/i);
  if (pathMatch?.[1]) return decodeRef(pathMatch[1]);

  try {
    if (/^https?:\/\//i.test(raw) || raw.includes("/productos")) {
      const asUrl = new URL(raw, getBarcodeSiteUrl());
      const fromQuery =
        asUrl.searchParams.get("bc") ||
        asUrl.searchParams.get("p") ||
        asUrl.searchParams.get("product");
      if (fromQuery) return decodeRef(fromQuery);
      const match = asUrl.pathname.match(/\/productos\/([^/?#]+)/i);
      if (match?.[1]) return decodeRef(match[1]);
    }
  } catch {
    // no era URL
  }
  return null;
}

function matchItemByRef(
  items: InventoryBarcodeItem[],
  ref: string
): InventoryBarcodeItem | null {
  const key = String(ref || "").trim().toLowerCase();
  if (!key) return null;
  const compact = compactCode(key);

  const exact = items.find((item) => {
    const id = String(item.id || "").toLowerCase();
    const slug = String(item.slug || "").toLowerCase();
    return id === key || slug === key;
  });
  if (exact) return exact;

  if (compact.length >= 6) {
    const byCompact = items.find((item) => {
      const idTok = productIdToken(item);
      const slugTok = compactCode(item.slug);
      return (
        (Boolean(idTok) && (idTok === compact || idTok.endsWith(compact) || compact.endsWith(idTok))) ||
        (Boolean(slugTok) && slugTok === compact)
      );
    });
    if (byCompact) return byCompact;
  }

  return null;
}

/**
 * Busca producto por QR/código.
 * - Cliente: el QR es la URL `/productos/{id}`
 * - Admin: esa misma URL (o `?bc=` / códigos internos viejos) identifica el producto
 */
export function findProductByBarcode(
  items: InventoryBarcodeItem[],
  scanned: string
): InventoryBarcodeItem | null {
  const pathRef = parseProductRefFromScan(scanned);
  if (pathRef) {
    const byPath = matchItemByRef(items, pathRef);
    if (byPath) return byPath;
  }

  const raw = String(scanned || "").trim();
  const byRaw = matchItemByRef(items, raw);
  if (byRaw) return byRaw;

  const code = compactCode(scanned);
  if (!code || code.length < 6) return null;

  // Código interno APO-{id}
  const byPrimary = items.find((item) => compactCode(barcodeValue(item)) === code);
  if (byPrimary) return byPrimary;

  // Id completo (UUID sin guiones) o cola del id dentro de un buffer cortado
  const byId = items.find((item) => {
    const id = productIdToken(item);
    if (!id) return false;
    return id === code || code === compactCode(item.id) || code.endsWith(id) || id.endsWith(code);
  });
  if (byId) return byId;

  // Etiquetas viejas (A + 8 chars) — solo exacto
  const byLegacy = items.find((item) => compactCode(legacyBarcodeValue(item)) === code);
  if (byLegacy) return byLegacy;

  return null;
}

export function brandLogoUrl(brandKey: BrandMarkKey): string {
  const path =
    brandKey === "apolo" || brandKey === "overts" || brandKey === "valtrom"
      ? OFFICIAL_BRAND_LOGOS[brandKey]
      : OFFICIAL_BRAND_LOGOS.apolo;
  // En iframe de impresión (about:blank) las rutas relativas fallan.
  if (typeof window !== "undefined" && path.startsWith("/")) {
    return `${window.location.origin}${path}`;
  }
  return path;
}

export function sortInventory(items: InventoryBarcodeItem[]): InventoryBarcodeItem[] {
  return [...items].sort((a, b) => {
    const brand = (a.brand || "").localeCompare(b.brand || "", "es", { sensitivity: "base" });
    if (brand !== 0) return brand;
    const name = a.name.localeCompare(b.name, "es", { sensitivity: "base" });
    if (name !== 0) return name;
    return (a.presentation || "").localeCompare(b.presentation || "", "es", {
      sensitivity: "base",
    });
  });
}

function expandCopies(items: InventoryBarcodeItem[], copies: number): InventoryBarcodeItem[] {
  const n = Math.max(1, Math.min(20, Math.floor(copies) || 1));
  if (n === 1) return items;
  const out: InventoryBarcodeItem[] = [];
  for (const item of items) {
    for (let i = 0; i < n; i++) out.push(item);
  }
  return out;
}

export type LabelViewModel = {
  brandKey: BrandMarkKey;
  brandMark: string;
  brandLabel: string;
  brandDisplayName: string;
  brandIconSvg: string;
  brandLogoUrl: string;
  name: string;
  nameShort: string;
  meta: string;
  /** Código interno corto (admin / legacy). */
  code: string;
  /** Contenido del QR/barras: URL pública (cliente) o código interno. */
  payload: string;
  symbology: BarcodeSymbology;
  barcodeSvg: string;
  qrSvg: string;
  footerRight: string;
  showBrandMark: boolean;
  showSkuText: boolean;
  compact: boolean;
};

function shortenName(name: string, maxChars: number): string {
  const clean = name.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

/** Datos listos para vista previa React o HTML de impresión. */
export async function buildLabelViewModel(
  item: InventoryBarcodeItem,
  options: BarcodePrintOptions = {}
): Promise<LabelViewModel> {
  const brand = resolveBrandMark(item, options.theme ?? "auto");
  const brandDef = getBrandMarkDef(brand.key);
  const code = barcodeValue(item);
  const size = getLabelSize(options.labelSize ?? "40x20");
  const compact = size.heightMm <= 22;
  const mid = size.heightMm <= 30;
  const symbology: BarcodeSymbology = options.symbology ?? "qr";
  const payload = barcodePayload(item, symbology);
  const targetWidthPx = Math.round((size.widthMm / 25.4) * 203 * 0.88);
  const barcodeSvg = code128Svg(symbology === "code128" ? payload : code, {
    height: compact ? 88 : mid ? 64 : 72,
    quietZone: 10,
    targetWidth: targetWidthPx,
    showText: false,
  });
  const qrMark = compact ? await qrSvg(payload, 140) : await qrSvg(payload, 120);
  const meta = [item.presentation, item.viscosity].filter(Boolean).join(" · ");
  const price = options.showPrice === false ? "" : formatPrice(item.price);
  const stock =
    options.showStock === false || item.stock == null || Number.isNaN(Number(item.stock))
      ? ""
      : `St:${Number(item.stock)}`;
  // Sello B/N grande: el PNG a color se ve borroso en 40×20 mm.
  const iconPx = compact ? 72 : mid ? 40 : 48;

  return {
    brandKey: brand.key,
    brandMark: brand.mark,
    brandLabel: brand.label,
    brandDisplayName: brandDef.displayName,
    brandIconSvg: brandMarkIconSvg(brand.key, iconPx),
    brandLogoUrl: brandLogoUrl(brand.key),
    name: item.name,
    nameShort: shortenName(item.name, compact ? 22 : mid ? 36 : 48),
    meta: compact ? "" : meta,
    code,
    payload,
    symbology,
    barcodeSvg,
    qrSvg: qrMark,
    footerRight: compact ? "" : [price, stock].filter(Boolean).join(" · "),
    showBrandMark: options.showBrandMark !== false,
    showSkuText: options.showSkuText !== false,
    compact,
  };
}

function buildLabelHtml(view: LabelViewModel): string {
  if (view.compact) {
    // Purista horizontal: símbolo (QR recomendado) + marca.
    const mark =
      view.symbology === "qr"
        ? `<div class="qr">${view.qrSvg}</div>`
        : `<div class="bars">${view.barcodeSvg}</div>`;
    return `
    <article class="label label--pure">
      <div class="symbol">${mark}</div>
      ${
        view.showBrandMark
          ? `<div class="brand-col">
              <div class="brand-plate">
                <img class="brand-logo" src="${escapeHtml(view.brandLogoUrl)}" alt="${escapeHtml(view.brandLabel)}" />
              </div>
            </div>`
          : ""
      }
    </article>
  `;
  }

  const symbol =
    view.symbology === "qr"
      ? `<div class="barcode qr">${view.qrSvg}</div>`
      : `<div class="barcode">${view.barcodeSvg}</div>`;

  return `
    <article class="label">
      ${
        view.showBrandMark
          ? `<div class="brand">
              <span class="brand-icon">${view.brandIconSvg}</span>
              <span class="mark">${escapeHtml(view.brandMark)}</span>
            </div>`
          : ""
      }
      <div class="name">${escapeHtml(view.nameShort)}</div>
      ${view.meta ? `<div class="meta">${escapeHtml(view.meta)}</div>` : ""}
      ${symbol}
      <div class="footer">
        ${view.showSkuText ? `<span class="sku">${escapeHtml(view.code)}</span>` : "<span></span>"}
        <span class="extra">${escapeHtml(view.footerRight)}</span>
      </div>
    </article>
  `;
}

export async function buildInventoryBarcodeDocument(
  items: InventoryBarcodeItem[],
  options: BarcodePrintOptions = {},
  docOptions: { autoPrint?: boolean; title?: string } = {}
): Promise<string> {
  const size = getLabelSize(options.labelSize ?? "40x20");
  const compact = size.heightMm <= 22;
  const mid = size.heightMm <= 30;
  const sorted = expandCopies(
    sortInventory(items.filter((p) => (p.slug || p.id || "").trim())),
    options.copies ?? 1
  );
  const generatedAt = new Date().toLocaleString("es-PE");
  const views = await Promise.all(sorted.map((item) => buildLabelViewModel(item, options)));
  const labels = views.map((view) => buildLabelHtml(view)).join("\n");
  const autoPrint = docOptions.autoPrint !== false;
  const title = docOptions.title || `Etiquetas (${sorted.length})`;
  const symbology = options.symbology ?? "qr";

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: ${size.widthMm}mm;
      background: #fff;
      color: #000;
      font-family: Arial Black, Arial, Helvetica, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .screen-bar {
      position: sticky;
      top: 0;
      z-index: 2;
      display: flex;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
      padding: 10px 12px;
      border-bottom: 1px solid #ccc;
      background: #f3f3f3;
      width: 100vw;
      max-width: 100%;
      font-family: "Segoe UI", system-ui, sans-serif;
    }
    .screen-bar h1 { font-size: 14px; }
    .screen-bar p { font-size: 12px; color: #444; margin-top: 2px; }
    .screen-bar button {
      border: 0;
      border-radius: 999px;
      background: #111;
      color: #fff;
      font-weight: 700;
      font-size: 13px;
      padding: 10px 16px;
      cursor: pointer;
    }
    .sheet { padding: 8px; }
    .label {
      width: ${size.widthMm}mm;
      height: ${size.heightMm}mm;
      padding: ${compact ? "1.2mm 1.6mm 1mm" : "1.6mm 1.8mm 1.4mm"};
      display: flex;
      flex-direction: column;
      gap: ${compact ? "0.8mm" : "0.6mm"};
      overflow: hidden;
      page-break-after: always;
      break-after: page;
      border: 1px dashed #bbb;
      background: #fff;
      color: #000;
    }
    .label:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    /* Purista 4×2 cm horizontal: QR/barras | marca */
    .label--pure {
      flex-direction: row;
      align-items: center;
      justify-content: flex-start;
      gap: 1.6mm;
      padding: 1.2mm 1.8mm;
    }
    .label--pure .symbol {
      flex: 0 0 auto;
      width: 15mm;
      height: 15mm;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .label--pure .qr svg,
    .label--pure .bars svg {
      width: 15mm !important;
      height: 15mm !important;
      display: block;
    }
    .label--pure .bars {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
    }
    .label--pure .bars svg {
      width: 100% !important;
      height: 12mm !important;
    }
    .label--pure .brand-col {
      flex: 1;
      min-width: 0;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0.3mm;
    }
    /* Placa oscura: los logos reales (Apolo/Overts/Valtrom) tienen partes blancas
       que desaparecen sobre el sticker blanco. */
    .label--pure .brand-plate {
      width: 100%;
      max-width: 20mm;
      height: 16.5mm;
      background: #000;
      border-radius: 1.2mm;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0.7mm;
      overflow: hidden;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .label--pure .brand-logo {
      width: 100%;
      height: 100%;
      object-fit: contain;
      object-position: center;
      display: block;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 0.7mm;
      border-bottom: 0.3mm solid #000;
      padding-bottom: 0.4mm;
      line-height: 1;
      min-height: 0;
    }
    .brand-icon {
      display: inline-flex;
      flex-shrink: 0;
      width: 4mm;
      height: 4mm;
    }
    .brand-icon svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .mark {
      font-size: ${mid ? "7.5pt" : "9pt"};
      font-weight: 900;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      white-space: nowrap;
      overflow: hidden;
    }
    .name {
      font-family: Arial, Helvetica, sans-serif;
      font-size: ${mid ? "8pt" : "10pt"};
      font-weight: 700;
      line-height: 1.1;
      max-height: ${mid ? "2.4em" : "2.6em"};
      overflow: hidden;
    }
    .meta {
      font-family: Arial, Helvetica, sans-serif;
      font-size: ${mid ? "6.5pt" : "7.5pt"};
      color: #000;
      opacity: 0.85;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .barcode {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 0;
    }
    .barcode svg {
      width: 100%;
      height: auto;
      max-height: ${mid ? "12mm" : "16mm"};
      shape-rendering: crispEdges;
      image-rendering: pixelated;
    }
    .footer {
      display: flex;
      justify-content: space-between;
      gap: 1mm;
      font-size: ${mid ? "6pt" : "7pt"};
      font-family: Consolas, "Courier New", monospace;
      line-height: 1.05;
    }
    .sku { font-weight: 700; word-break: break-all; }
    .extra { white-space: nowrap; }
    .empty { padding: 24px; text-align: center; color: #444; width: auto; }
    @media print {
      .screen-bar { display: none !important; }
      .sheet { padding: 0; }
      .label {
        border: 0 !important;
        width: ${size.widthMm}mm;
        height: ${size.heightMm}mm;
      }
      @page {
        size: ${size.widthMm}mm ${size.heightMm}mm;
        margin: 0;
      }
    }
  </style>
</head>
<body>
  <div class="screen-bar">
    <div>
      <h1>Etiquetas · ${symbology === "qr" ? "QR" : "Code128"} · Apolo / Overts / Valtrom</h1>
      <p>${sorted.length} etiqueta(s) · ${size.widthMm}×${size.heightMm} mm · ${escapeHtml(generatedAt)}</p>
    </div>
    <button type="button" id="print-btn">Imprimir</button>
  </div>
  ${
    sorted.length
      ? `<div class="sheet">${labels}</div>`
      : `<p class="empty">No hay productos con código para imprimir.</p>`
  }
  <script>
    function doPrint() {
      try { window.focus(); } catch (e) {}
      window.print();
    }
    document.getElementById("print-btn")?.addEventListener("click", doPrint);
    // Autoprint solo en impresión directa (iframe/popup), no en archivos guardados.
    if (${autoPrint ? "true" : "false"} && window.frameElement == null) {
      window.addEventListener("load", function () {
        setTimeout(doPrint, 350);
      });
    }
  </script>
</body>
</html>`;
}

function stampFilename(prefix: string, ext: string): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${prefix}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.${ext}`;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function safeFilePart(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40)
    .toLowerCase() || "etiqueta";
}

/** Descarga un HTML listo para guardar y abrir después (botón Imprimir, sin autoprint). */
export async function downloadBarcodeLabelsHtml(
  items: InventoryBarcodeItem[],
  options: BarcodePrintOptions = {}
): Promise<{ ok: boolean; count: number; filename?: string; error?: string }> {
  if (typeof window === "undefined") {
    return { ok: false, count: 0, error: "Solo disponible en el navegador." };
  }
  const printable = items.filter((p) => (p.slug || p.id || "").trim());
  if (!printable.length) {
    return { ok: false, count: 0, error: "No hay productos para generar." };
  }
  const count = expandCopies(printable, options.copies ?? 1).length;
  const size = getLabelSize(options.labelSize ?? "40x20");
  const html = await buildInventoryBarcodeDocument(printable, options, {
    autoPrint: false,
    title: `Etiquetas Apolo ${size.widthMm}x${size.heightMm}mm`,
  });
  const filename = stampFilename(`etiquetas-${size.id}`, "html");
  triggerDownload(new Blob([html], { type: "text/html;charset=utf-8" }), filename);
  return { ok: true, count, filename };
}

function loadSvgImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // Algunos motores fallan con width="100%" al rasterizar: forzar px del viewBox.
    const fixed = svg.replace(
      /<svg([^>]*?)width="100%"/i,
      (_m, attrs: string) => {
        const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/i.exec(svg);
        const w = vb ? vb[1] : "300";
        return `<svg${attrs}width="${w}"`;
      }
    );
    const blob = new Blob([fixed], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo renderizar el código de barras."));
    };
    img.src = url;
  });
}

function loadUrlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo cargar el logo."));
    img.src = src;
  });
}

/** Dibuja el logo real sobre placa negra (así se ven las partes claras del logo). */
async function drawBrandLogo(
  ctx: CanvasRenderingContext2D,
  src: string,
  x: number,
  y: number,
  maxW: number,
  maxH: number
) {
  const pad = Math.max(3, Math.round(Math.min(maxW, maxH) * 0.06));
  const radius = Math.max(4, Math.round(Math.min(maxW, maxH) * 0.08));

  // Placa negra
  ctx.fillStyle = "#000000";
  ctx.beginPath();
  const r = radius;
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + maxW, y, x + maxW, y + maxH, r);
  ctx.arcTo(x + maxW, y + maxH, x, y + maxH, r);
  ctx.arcTo(x, y + maxH, x, y, r);
  ctx.arcTo(x, y, x + maxW, y, r);
  ctx.closePath();
  ctx.fill();

  const img = await loadUrlImage(src);
  const boxW = maxW - pad * 2;
  const boxH = maxH - pad * 2;
  const scale = Math.min(boxW / img.width, boxH / img.height);
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const dx = x + Math.round((maxW - w) / 2);
  const dy = y + Math.round((maxH - h) / 2);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, dx, dy, w, h);
}

/** Inyecta pHYs (DPI) para que BIENEX/apps abran el PNG a tamaño real sin agrandar. */
async function withPngDpi(blob: Blob, dpi: number): Promise<Blob> {
  try {
    const buf = new Uint8Array(await blob.arrayBuffer());
    if (buf.length < 33 || buf[0] !== 0x89 || buf[1] !== 0x50) return blob;

    const ppm = Math.round(dpi * 39.3700787);
    const phys = new Uint8Array(9);
    const view = new DataView(phys.buffer);
    view.setUint32(0, ppm);
    view.setUint32(4, ppm);
    phys[8] = 1; // metro

    const type = new TextEncoder().encode("pHYs");
    const chunkData = new Uint8Array(4 + 4 + 9 + 4);
    const dv = new DataView(chunkData.buffer);
    dv.setUint32(0, 9);
    chunkData.set(type, 4);
    chunkData.set(phys, 8);
    // CRC de type+data
    const crcBuf = new Uint8Array(4 + 9);
    crcBuf.set(type, 0);
    crcBuf.set(phys, 4);
    dv.setUint32(8 + 9, pngCrc32(crcBuf));

    // Insertar pHYs justo después de IHDR (bytes 8..33 = length+IHDR+crc)
    const ihdrEnd = 8 + 4 + 4 + 13 + 4;
    const out = new Uint8Array(buf.length + chunkData.length);
    out.set(buf.subarray(0, ihdrEnd), 0);
    out.set(chunkData, ihdrEnd);
    out.set(buf.subarray(ihdrEnd), ihdrEnd + chunkData.length);
    return new Blob([out], { type: "image/png" });
  } catch {
    return blob;
  }
}

function pngCrc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c ^= data[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * PNG exacto para BIENEX (203 dpi).
 * Sticker 40×20 → 320×160 px. Purista: QR (recomendado) + marca.
 */
export async function renderLabelPngBlob(
  item: InventoryBarcodeItem,
  options: BarcodePrintOptions = {},
  dpi = THERMAL_LABEL_DPI
): Promise<Blob> {
  const size = getLabelSize(options.labelSize ?? "40x20");
  const view = await buildLabelViewModel(item, options);
  const px = labelPixelSize(size, dpi);
  const width = px.width;
  const height = px.height;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas no disponible.");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#000000";
  ctx.textBaseline = "top";
  ctx.imageSmoothingEnabled = false;

  const compact = size.heightMm <= 22;
  const padX = Math.round(width * (compact ? 0.04 : 0.05));
  const padY = Math.round(height * (compact ? 0.06 : 0.06));
  const contentW = width - padX * 2;

  if (compact) {
    // ——— Purista horizontal: [QR]  overts ———
    const symbolSize = Math.min(height - padY * 2, Math.round(width * 0.42));
    const symbolX = padX;
    const symbolY = Math.round((height - symbolSize) / 2);

    if (view.symbology === "qr") {
      await drawQrToCanvas(ctx, view.payload, symbolX, symbolY, symbolSize);
    } else {
      drawCode128ToCanvas(ctx, view.payload, {
        x: symbolX,
        y: symbolY + Math.round(symbolSize * 0.1),
        maxWidth: symbolSize,
        height: Math.round(symbolSize * 0.8),
        quietZone: 8,
      });
    }

    if (view.showBrandMark) {
      const textX = symbolX + symbolSize + Math.round(width * 0.03);
      const textW = Math.max(48, width - textX - padX);
      const textH = height - padY * 2;
      try {
        await drawBrandLogo(ctx, view.brandLogoUrl, textX, padY, textW, textH);
      } catch {
        const nameSize = Math.max(14, Math.round(height * 0.18));
        ctx.font = `800 ${nameSize}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(view.brandDisplayName, textX + textW / 2, height / 2, textW);
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
      }
    }
  } else {
    let y = padY;

    if (view.showBrandMark) {
      const brandSize = Math.max(11, Math.round(height * 0.11));
      ctx.font = `900 ${brandSize}px Arial, Helvetica, sans-serif`;
      ctx.fillText(view.brandMark, padX, y, contentW);
      y += brandSize + Math.round(height * 0.02);
      ctx.fillRect(padX, y, contentW, Math.max(1, Math.round(height * 0.012)));
      y += Math.round(height * 0.035);
    }

    const nameSize = Math.max(9, Math.round(height * 0.12));
    ctx.font = `700 ${nameSize}px Arial, Helvetica, sans-serif`;
    const nameLines = wrapCanvasText(ctx, view.nameShort || view.name, contentW, 2);
    for (const line of nameLines) {
      ctx.fillText(line, padX, y, contentW);
      y += nameSize + 2;
    }

    if (view.meta) {
      const metaSize = Math.max(8, Math.round(height * 0.08));
      ctx.font = `400 ${metaSize}px Arial, Helvetica, sans-serif`;
      ctx.fillText(view.meta, padX, y, contentW);
      y += metaSize + Math.round(height * 0.02);
    }

    const footerH = Math.round(height * 0.12);
    const barcodeTop = y;
    const barcodeBottom = height - padY - footerH;
    const barcodeAreaH = Math.max(24, barcodeBottom - barcodeTop);
    if (view.symbology === "qr") {
      const q = Math.min(contentW, barcodeAreaH);
      await drawQrToCanvas(
        ctx,
        view.payload,
        padX + Math.round((contentW - q) / 2),
        barcodeTop + Math.round((barcodeAreaH - q) / 2),
        q
      );
    } else {
      drawCode128ToCanvas(ctx, view.payload, {
        x: padX,
        y: barcodeTop,
        maxWidth: contentW,
        height: barcodeAreaH,
        quietZone: 10,
      });
    }

    const footerSize = Math.max(7, Math.round(height * 0.075));
    ctx.font = `700 ${footerSize}px Consolas, "Courier New", monospace`;
    const footerY = height - padY - footerSize;
    if (view.showSkuText) ctx.fillText(view.code, padX, footerY, contentW * 0.65);
    if (view.footerRight) {
      const tw = ctx.measureText(view.footerRight).width;
      ctx.font = `400 ${footerSize}px Consolas, "Courier New", monospace`;
      ctx.fillText(view.footerRight, Math.max(padX, width - padX - tw), footerY);
    }
  }

  const raw = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/png")
  );
  if (!raw) throw new Error("No se pudo generar el PNG.");
  return withPngDpi(raw, dpi);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const trial = `${current} ${words[i]}`;
    if (ctx.measureText(trial).width <= maxWidth) {
      current = trial;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        // resto en la última línea truncada
        const rest = [current, ...words.slice(i + 1)].join(" ");
        let clipped = rest;
        while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
          clipped = clipped.slice(0, -1);
        }
        lines.push(ctx.measureText(rest).width > maxWidth ? `${clipped}…` : rest);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

/** Carga un logo (ruta pública) como data URL para embeber en el PDF. */
async function fetchImageDataUrl(url: string): Promise<string | null> {
  try {
    const absolute = url.startsWith("http")
      ? url
      : `${window.location.origin}${url.startsWith("/") ? "" : "/"}${url}`;
    const res = await fetch(absolute);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * PDF de etiquetas 40×20 mm: QR izquierda + logo en placa negra derecha
 * (mismo diseño que BIENEX). Debajo de cada sticker va el nombre del producto.
 */
export async function downloadBarcodeLabelsPdf(
  items: InventoryBarcodeItem[],
  options: BarcodePrintOptions = {}
): Promise<{ ok: boolean; count: number; filename?: string; error?: string }> {
  if (typeof window === "undefined") {
    return { ok: false, count: 0, error: "Solo disponible en el navegador." };
  }

  const printable = sortInventory(items.filter((p) => (p.slug || p.id || "").trim()));
  if (!printable.length) {
    return { ok: false, count: 0, error: "No hay productos para generar el PDF." };
  }
  if (printable.length > 500) {
    return {
      ok: false,
      count: printable.length,
      error: "Máximo 500 productos por PDF. Filtra por marca o selección.",
    };
  }

  try {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();

    // Sticker real 40×20 + franja de nombre debajo (para identificar al cortar).
    const labelW = 40;
    const labelH = 20;
    const nameBand = 7;
    const cellW = labelW;
    const cellH = labelH + nameBand;
    const marginX = 10;
    const marginY = 14;
    const gapX = 5;
    const gapY = 4;
    const cols = Math.max(1, Math.floor((pageW - marginX * 2 + gapX) / (cellW + gapX)));
    const rows = Math.max(1, Math.floor((pageH - marginY * 2 + gapY) / (cellH + gapY)));
    const perPage = cols * rows;
    const symbology: BarcodeSymbology = options.symbology ?? "qr";
    const showBrand = options.showBrandMark !== false;

    const logoCache = new Map<string, string | null>();
    async function logoForItem(item: InventoryBarcodeItem): Promise<string | null> {
      const brand = resolveBrandMark(item, options.theme ?? "auto");
      const key = brand.key;
      if (logoCache.has(key)) return logoCache.get(key) ?? null;
      const url = brandLogoUrl(key);
      const data = await fetchImageDataUrl(url.split("?")[0]);
      logoCache.set(key, data);
      return data;
    }

    const drawHeader = (pageIndex: number) => {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(30, 30, 30);
      doc.text(`Apolo Import · Etiquetas QR 40×20 (${printable.length})`, marginX, 9);
      doc.setFontSize(7);
      doc.setTextColor(120, 120, 120);
      doc.text(
        pageIndex === 0 ? new Date().toLocaleString("es-PE") : `pág. ${pageIndex + 1}`,
        pageW - marginX,
        9,
        { align: "right" }
      );
    };

    drawHeader(0);

    for (let i = 0; i < printable.length; i++) {
      if (i > 0 && i % perPage === 0) {
        doc.addPage();
        drawHeader(Math.floor(i / perPage));
      }

      const item = printable[i];
      const slot = i % perPage;
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const x = marginX + col * (cellW + gapX);
      const y = marginY + row * (cellH + gapY);

      // Fondo blanco + guía de corte
      doc.setDrawColor(210, 210, 210);
      doc.setLineWidth(0.2);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(x, y, labelW, labelH, 0.8, 0.8, "FD");

      const pad = 1.4;
      const qrSize = labelH - pad * 2;
      const payload = barcodePayload(item, symbology);
      const qrUrl = await qrDataUrl(payload, { size: 320, margin: 1 });
      doc.addImage(qrUrl, "PNG", x + pad, y + pad, qrSize, qrSize);

      if (showBrand) {
        const plateX = x + pad + qrSize + 1.2;
        const plateW = labelW - (plateX - x) - pad;
        const plateH = labelH - pad * 2;
        doc.setFillColor(0, 0, 0);
        doc.roundedRect(plateX, y + pad, plateW, plateH, 1.4, 1.4, "F");

        const logo = await logoForItem(item);
        if (logo) {
          const inset = 1.1;
          const format = logo.includes("image/jpeg") || logo.includes(".jpg") ? "JPEG" : "PNG";
          doc.addImage(
            logo,
            format,
            plateX + inset,
            y + pad + inset,
            plateW - inset * 2,
            plateH - inset * 2
          );
        } else {
          const brand = resolveBrandMark(item, options.theme ?? "auto");
          doc.setTextColor(255, 255, 255);
          doc.setFont("helvetica", "bold");
          doc.setFontSize(7);
          doc.text(brand.mark || brand.label, plateX + plateW / 2, y + pad + plateH / 2, {
            align: "center",
            baseline: "middle",
          });
        }
      }

      // Nombre debajo (fuera del sticker, para identificar en el PDF)
      const name = String(item.name || "Sin nombre").trim();
      const meta = [item.brand, item.presentation].filter(Boolean).join(" · ");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(25, 25, 25);
      const nameLines = doc.splitTextToSize(name, labelW) as string[];
      doc.text(nameLines.slice(0, 1), x + labelW / 2, y + labelH + 2.2, {
        align: "center",
        baseline: "top",
      });
      if (meta) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(5.5);
        doc.setTextColor(110, 110, 110);
        const metaLines = doc.splitTextToSize(meta, labelW) as string[];
        doc.text(metaLines.slice(0, 1), x + labelW / 2, y + labelH + 4.8, {
          align: "center",
          baseline: "top",
        });
      }

      if (slot === perPage - 1) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    const filename = stampFilename(`apolo-etiquetas-qr-${printable.length}`, "pdf");
    const blob = doc.output("blob");
    triggerDownload(blob, filename);
    return { ok: true, count: printable.length, filename };
  } catch (error) {
    return {
      ok: false,
      count: 0,
      error: error instanceof Error ? error.message : "No se pudo generar el PDF.",
    };
  }
}

/** Descarga PNG(s) de etiquetas para guardar e imprimir después desde la app de la impresora. */
export async function downloadBarcodeLabelsPng(
  items: InventoryBarcodeItem[],
  options: BarcodePrintOptions = {}
): Promise<{ ok: boolean; count: number; error?: string }> {
  if (typeof window === "undefined") {
    return { ok: false, count: 0, error: "Solo disponible en el navegador." };
  }
  const printable = expandCopies(
    sortInventory(items.filter((p) => (p.slug || p.id || "").trim())),
    options.copies ?? 1
  );
  if (!printable.length) {
    return { ok: false, count: 0, error: "No hay productos para generar." };
  }
  if (printable.length > 40) {
    return {
      ok: false,
      count: printable.length,
      error: "Máximo 40 PNG por vez. Usa «Descargar HTML» para lotes grandes.",
    };
  }

  try {
    for (let i = 0; i < printable.length; i++) {
      const item = printable[i];
      const blob = await renderLabelPngBlob(item, options);
      const base = safeFilePart(barcodeValue(item) || item.name);
      const size = getLabelSize(options.labelSize ?? "40x20");
      const filename =
        printable.length === 1
          ? stampFilename(`bienex-${size.id}-${base}`, "png")
          : `bienex-${size.id}-${String(i + 1).padStart(2, "0")}-${base}.png`;
      triggerDownload(blob, filename);
      // Evita que el navegador bloquee descargas en ráfaga.
      if (i < printable.length - 1) {
        await new Promise((r) => setTimeout(r, 280));
      }
    }
    return { ok: true, count: printable.length };
  } catch (error) {
    return {
      ok: false,
      count: 0,
      error: error instanceof Error ? error.message : "No se pudieron generar las imágenes.",
    };
  }
}

/* ——— Lotes guardados en el navegador (imprimir después) ——— */

export const BARCODE_BATCHES_KEY = "apolo_admin_barcode_batches_v1";

export type SavedBarcodeBatch = {
  id: string;
  name: string;
  createdAt: string;
  options: BarcodePrintOptions;
  items: InventoryBarcodeItem[];
};

export function listSavedBarcodeBatches(): SavedBarcodeBatch[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(BARCODE_BATCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedBarcodeBatch[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSavedBarcodeBatches(batches: SavedBarcodeBatch[]) {
  localStorage.setItem(BARCODE_BATCHES_KEY, JSON.stringify(batches.slice(0, 30)));
}

export function saveBarcodeBatch(
  name: string,
  items: InventoryBarcodeItem[],
  options: BarcodePrintOptions = {}
): { ok: boolean; batch?: SavedBarcodeBatch; error?: string } {
  if (typeof window === "undefined") {
    return { ok: false, error: "Solo disponible en el navegador." };
  }
  const printable = sortInventory(items.filter((p) => (p.slug || p.id || "").trim()));
  if (!printable.length) {
    return { ok: false, error: "No hay productos para guardar." };
  }
  const batch: SavedBarcodeBatch = {
    id: `batch-${Date.now()}`,
    name: name.trim() || `Lote ${new Date().toLocaleString("es-PE")}`,
    createdAt: new Date().toISOString(),
    options: { ...options },
    items: printable,
  };
  const next = [batch, ...listSavedBarcodeBatches().filter((b) => b.id !== batch.id)];
  writeSavedBarcodeBatches(next);
  return { ok: true, batch };
}

export function deleteSavedBarcodeBatch(id: string): void {
  if (typeof window === "undefined") return;
  writeSavedBarcodeBatches(listSavedBarcodeBatches().filter((b) => b.id !== id));
}

/**
 * Abre impresión en iframe oculto (más fiable que popup vacío en impresoras de etiquetas).
 * Si el iframe falla, intenta ventana emergente.
 */
export async function printInventoryBarcodes(
  items: InventoryBarcodeItem[],
  options: BarcodePrintOptions = {}
): Promise<{
  ok: boolean;
  count: number;
  error?: string;
}> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { ok: false, count: 0, error: "Solo disponible en el navegador." };
  }

  const printable = items.filter((p) => (p.slug || p.id || "").trim());
  if (!printable.length) {
    return { ok: false, count: 0, error: "No hay productos para imprimir." };
  }

  const count = expandCopies(printable, options.copies ?? 1).length;
  const html = await buildInventoryBarcodeDocument(printable, options);

  try {
    const existing = document.getElementById("apolo-barcode-print-frame");
    if (existing) existing.remove();

    const iframe = document.createElement("iframe");
    iframe.id = "apolo-barcode-print-frame";
    iframe.setAttribute("title", "Impresión de etiquetas");
    iframe.style.cssText =
      "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;";
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      iframe.remove();
      return printViaPopup(html, count);
    }

    doc.open();
    doc.write(html);
    doc.close();

    const cleanup = () => {
      setTimeout(() => {
        try {
          iframe.remove();
        } catch {
          // ignore
        }
      }, 1500);
    };

    await new Promise((r) => setTimeout(r, 400));
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      cleanup();
      return printViaPopup(html, count);
    }
    cleanup();
    return { ok: true, count };
  } catch {
    return printViaPopup(html, count);
  }
}

function printViaPopup(html: string, count: number): {
  ok: boolean;
  count: number;
  error?: string;
} {
  const popup = window.open("", "_blank", "noopener,noreferrer,width=520,height=640");
  if (!popup) {
    return {
      ok: false,
      count,
      error:
        "No se pudo abrir la impresión. Permite ventanas emergentes o vuelve a intentarlo.",
    };
  }
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  return { ok: true, count };
}
