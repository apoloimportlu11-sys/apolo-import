/**
 * CODE128B → SVG para impresora térmica.
 * Proporciones exactas (sin redondeo por barra) para que la pistola pueda leer.
 */

const CODE128B: Record<string, number> = (() => {
  const map: Record<string, number> = {};
  for (let i = 0; i < 95; i++) {
    map[String.fromCharCode(32 + i)] = i;
  }
  return map;
})();

/** Pattern widths for codes 0–106 (bars/spaces, 11 modules except STOP = 13). */
const PATTERNS: string[] = [
  "212222","222122","222221","121223","121322","131222","122213","122312","132212","221213",
  "221312","231212","112232","122132","122231","113222","123122","123221","223211","221132",
  "221231","213212","223112","312131","311222","321122","321221","312212","322112","322211",
  "212123","212321","232121","111323","131123","131321","112313","132113","132311","211313",
  "231113","231311","112133","112331","132131","113123","113321","133121","313121","211331",
  "231131","213113","213311","213131","311123","311321","331121","312113","312311","332111",
  "314111","221411","431111","111224","111422","121124","121421","141122","141221","112214",
  "112412","122114","122411","142112","142211","241211","221114","413111","241112","134111",
  "111242","121142","121241","114212","124112","124211","411212","421112","421211","212141",
  "214121","412121","111143","111341","131141","114113","114311","411113","411311","113141",
  "114131","311141","411131","211412","211214","211232","2331112",
];

const START_B = 104;
const STOP = 106;

export function encodeCode128B(text: string): number[] {
  // Solo ASCII imprimible; sin caracteres raros que rompen el lector.
  const value = text.replace(/[^\x20-\x7E]/g, "").slice(0, 32);
  if (!value) return [];

  const codes: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < value.length; i++) {
    const code = CODE128B[value[i]];
    if (code == null) continue;
    codes.push(code);
    checksum += code * (codes.length - 1);
  }

  if (codes.length === 1) return [];

  codes.push(checksum % 103);
  codes.push(STOP);
  return codes;
}

/** Cuenta módulos del símbolo (sin quiet zone). */
export function code128ModuleCount(text: string): number {
  const codes = encodeCode128B(text);
  let modules = 0;
  for (const code of codes) {
    const pattern = PATTERNS[code];
    if (!pattern) continue;
    for (const ch of pattern) modules += Number(ch);
  }
  return modules;
}

export function code128Svg(
  text: string,
  options?: {
    height?: number;
    moduleWidth?: number;
    showText?: boolean;
    /** Quiet zone en módulos (≥10 recomendado Code128). */
    quietZone?: number;
    /** Ancho máximo disponible; el módulo se ajusta para CABER sin comprimir después. */
    targetWidth?: number;
  }
): string {
  const height = Math.max(24, Math.round(options?.height ?? 56));
  const showText = options?.showText === true;
  const quietModules = Math.max(10, Math.round(options?.quietZone ?? 10));
  const codes = encodeCode128B(text);
  if (!codes.length) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="${height}"><text x="4" y="20" font-size="10">SIN CODIGO</text></svg>`;
  }

  const dataModules = code128ModuleCount(text);
  const totalModules = dataModules + quietModules * 2;

  let moduleWidth = options?.moduleWidth ?? 2;
  if (options?.targetWidth && totalModules > 0) {
    const fitted = Math.floor(options.targetWidth / totalModules);
    // Preferir módulo ≥2 (térmica). Si el código es corto, un 10–15% de
    // escala vía viewBox/meet sigue siendo legible; lo ilegible era comprimir 3–4×.
    moduleWidth = Math.max(fitted >= 2 ? fitted : totalModules * 2 <= options.targetWidth * 1.15 ? 2 : 1, 1);
  } else {
    moduleWidth = Math.max(2, Math.round(moduleWidth));
  }

  const quiet = quietModules * moduleWidth;
  let x = quiet;
  const bars: string[] = [];

  for (const code of codes) {
    const pattern = PATTERNS[code];
    if (!pattern) continue;
    let bar = true;
    for (const ch of pattern) {
      const w = Number(ch) * moduleWidth;
      if (bar && w > 0) {
        // Anchos exactos múltiplos del módulo (sin Math.round por barra).
        bars.push(`<rect x="${x}" y="0" width="${w}" height="${height}" fill="#000"/>`);
      }
      x += w;
      bar = !bar;
    }
  }

  const width = x + quiet;
  const textY = height + 12;
  const totalH = showText ? height + 18 : height;

  // width="100%" + viewBox: el sticker escala sin romper proporciones Code128.
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ${width} ${totalH}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeXml(text)}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#fff"/>`,
    ...bars,
    showText
      ? `<text x="${width / 2}" y="${textY}" text-anchor="middle" font-family="ui-monospace, Consolas, monospace" font-size="10" fill="#000">${escapeXml(text)}</text>`
      : "",
    `</svg>`,
  ].join("");
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Dibuja Code128 directo en canvas (sin SVG).
 * Ideal para PNG de BIENEX/Niimbot: barras pixel-perfect a 203 dpi.
 * Devuelve el ancho real usado.
 */
export function drawCode128ToCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  opts: {
    x: number;
    y: number;
    maxWidth: number;
    height: number;
    quietZone?: number;
  }
): { width: number; moduleWidth: number } {
  const quietModules = Math.max(10, Math.round(opts.quietZone ?? 10));
  const codes = encodeCode128B(text);
  if (!codes.length) return { width: 0, moduleWidth: 0 };

  let dataModules = 0;
  for (const code of codes) {
    const pattern = PATTERNS[code];
    if (!pattern) continue;
    for (const ch of pattern) dataModules += Number(ch);
  }
  const totalModules = dataModules + quietModules * 2;
  const moduleWidth = Math.max(1, Math.floor(opts.maxWidth / totalModules));
  const symbolWidth = totalModules * moduleWidth;
  const originX = Math.round(opts.x + (opts.maxWidth - symbolWidth) / 2);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(opts.x, opts.y, opts.maxWidth, opts.height);
  ctx.fillStyle = "#000000";

  let x = originX + quietModules * moduleWidth;
  for (const code of codes) {
    const pattern = PATTERNS[code];
    if (!pattern) continue;
    let bar = true;
    for (const ch of pattern) {
      const w = Number(ch) * moduleWidth;
      if (bar) {
        ctx.fillRect(x, opts.y, w, opts.height);
      }
      x += w;
      bar = !bar;
    }
  }

  return { width: symbolWidth, moduleWidth };
}
