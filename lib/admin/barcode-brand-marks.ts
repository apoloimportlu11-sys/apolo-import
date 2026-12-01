import type { OfficialBrandKey } from "@/lib/catalog/display";

/**
 * Sellos B/N de marca para sticker térmico.
 * Contraste alto, trazos gruesos — legibles a ~8–10 mm.
 */

export type BrandMarkKey = OfficialBrandKey | "neutral";

type MarkDef = {
  key: BrandMarkKey;
  label: string;
  wordmark: string;
  displayName: string;
  iconSvg: string;
};

const MARKS: Record<BrandMarkKey, MarkDef> = {
  apolo: {
    key: "apolo",
    label: "Apolo",
    wordmark: "APOLO",
    displayName: "apolo",
    // Escudo + gota (identidad lubricantes Apolo).
    iconSvg: `
      <path d="M12 1.6 L20.4 5.2 V12.4 C20.4 17.2 16.8 21.2 12 22.4 C7.2 21.2 3.6 17.2 3.6 12.4 V5.2 Z" fill="#000"/>
      <path d="M12 5.8 C12 5.8 8.2 11.2 8.2 13.6 A3.8 3.8 0 0 0 15.8 13.6 C15.8 11.2 12 5.8 12 5.8Z" fill="#fff"/>
      <circle cx="12" cy="13.7" r="1.35" fill="#000"/>
    `,
  },
  overts: {
    key: "overts",
    label: "Overts",
    wordmark: "OVERTS",
    displayName: "overts",
    // Hexágono sólido + chevron.
    iconSvg: `
      <path d="M12 1.8 L21.2 7.1 V16.9 L12 22.2 L2.8 16.9 V7.1 Z" fill="#000"/>
      <path d="M7.6 13.6 L12 8.6 L16.4 13.6" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="square" stroke-linejoin="miter"/>
      <path d="M8.8 16.4 H15.2" stroke="#fff" stroke-width="2.4" stroke-linecap="square"/>
    `,
  },
  valtrom: {
    key: "valtrom",
    label: "Valtrom",
    wordmark: "VALTROM",
    displayName: "valtrom",
    // Engranaje sólido (repuestos).
    iconSvg: `
      <path d="M12 2 L13.5 5.1 L16.7 4.2 L17.4 7.4 L20.6 8.1 L19.6 11.2 L22.4 12.5 L19.6 13.8 L20.6 16.9 L17.4 17.6 L16.7 20.8 L13.5 19.9 L12 23 L10.5 19.9 L7.3 20.8 L6.6 17.6 L3.4 16.9 L4.4 13.8 L1.6 12.5 L4.4 11.2 L3.4 8.1 L6.6 7.4 L7.3 4.2 L10.5 5.1 Z" fill="#000"/>
      <circle cx="12" cy="12.5" r="4" fill="#fff"/>
      <circle cx="12" cy="12.5" r="1.7" fill="#000"/>
    `,
  },
  neutral: {
    key: "neutral",
    label: "Apolo Import",
    wordmark: "APOLO",
    displayName: "apolo",
    iconSvg: `
      <path d="M12 1.6 L20.4 5.2 V12.4 C20.4 17.2 16.8 21.2 12 22.4 C7.2 21.2 3.6 17.2 3.6 12.4 V5.2 Z" fill="#000"/>
      <path d="M8 15.2 V9 L12 13.2 L16 9 V15.2" fill="none" stroke="#fff" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="square"/>
    `,
  },
};

export function getBrandMarkDef(key: BrandMarkKey): MarkDef {
  return MARKS[key] || MARKS.neutral;
}

export function brandMarkIconSvg(key: BrandMarkKey, sizePx = 48): string {
  const def = getBrandMarkDef(key);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 24 24" shape-rendering="geometricPrecision" aria-hidden="true">${def.iconSvg}</svg>`;
}
