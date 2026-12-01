import QRCode from "qrcode";

/** QR B/N para sticker térmico. Error correction M = buen equilibrio tamaño/robustez. */
export async function qrDataUrl(
  text: string,
  options?: { size?: number; margin?: number }
): Promise<string> {
  const size = options?.size ?? 256;
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: "M",
    margin: options?.margin ?? 1,
    width: size,
    color: { dark: "#000000", light: "#FFFFFF" },
  });
}

export async function qrSvg(text: string, size = 128): Promise<string> {
  return QRCode.toString(text, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 1,
    width: size,
    color: { dark: "#000000", light: "#FFFFFF" },
  });
}

export async function drawQrToCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number
): Promise<void> {
  const canvas = document.createElement("canvas");
  await QRCode.toCanvas(canvas, text, {
    errorCorrectionLevel: "M",
    margin: 1,
    width: size,
    color: { dark: "#000000", light: "#FFFFFF" },
  });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, x, y, size, size);
}
