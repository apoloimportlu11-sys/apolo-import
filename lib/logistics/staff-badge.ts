export const BRAND = {
  apolo: "#C90012",
  overts: "#FFD000",
  valtrom: "#27549B",
  ink: "#1A1A1A",
  paper: "#FFFFFF",
  mute: "#5C5C5C",
} as const;

export type StaffBadgePerson = {
  name: string;
  jobTitle: string;
  employeeCode: string;
  hireDate: string | null;
  photoUrl: string;
};

export function formatHireDate(value: string | null) {
  if (!value) return "";
  const [year, month, day] = value.slice(0, 10).split("-");
  if (!year || !month || !day) return "";
  return `${day}/${month}/${year}`;
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("No se pudo cargar la foto del carnet."));
    image.src = url;
  });
}

function canvasBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("No se pudo armar la imagen del carnet."));
    }, "image/png");
  });
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function cover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / image.width, h / image.height);
  const dw = image.width * scale;
  const dh = image.height * scale;
  ctx.drawImage(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > max && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

export async function renderStaffFace(person: StaffBadgePerson) {
  const width = 840;
  const height = 1320;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo dibujar el carnet.");

  ctx.fillStyle = BRAND.paper;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = BRAND.apolo;
  ctx.fillRect(0, 0, width, 28);
  ctx.fillStyle = BRAND.overts;
  ctx.fillRect(0, 28, width, 14);
  ctx.fillStyle = BRAND.valtrom;
  ctx.fillRect(0, 42, width, 14);

  ctx.fillStyle = BRAND.apolo;
  ctx.beginPath();
  ctx.moveTo(72, 108);
  ctx.lineTo(108, 168);
  ctx.lineTo(36, 168);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = BRAND.ink;
  ctx.font = "800 54px Oswald, Manrope, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("APOLO", 124, 158);
  ctx.fillStyle = BRAND.mute;
  ctx.font = "600 22px Manrope, sans-serif";
  ctx.fillText("Personal de campo", 126, 192);

  const photo = await loadImage(person.photoUrl);
  const px = 210;
  const py = 240;
  const pw = 420;
  const ph = 520;
  ctx.save();
  roundedRect(ctx, px, py, pw, ph, 28);
  ctx.clip();
  cover(ctx, photo, px, py, pw, ph);
  ctx.restore();
  ctx.strokeStyle = "#E6E6E6";
  ctx.lineWidth = 2;
  roundedRect(ctx, px, py, pw, ph, 28);
  ctx.stroke();

  ctx.fillStyle = BRAND.ink;
  ctx.font = "700 46px Oswald, Manrope, sans-serif";
  ctx.textAlign = "center";
  const nameLines = wrap(ctx, person.name.toUpperCase(), 720);
  nameLines.forEach((line, index) => {
    ctx.fillText(line, width / 2, 830 + index * 52);
  });

  const afterName = 830 + nameLines.length * 52;
  ctx.fillStyle = BRAND.apolo;
  ctx.font = "700 28px Manrope, sans-serif";
  ctx.fillText(person.jobTitle || "Vendedor", width / 2, afterName + 8);

  ctx.fillStyle = BRAND.mute;
  ctx.font = "600 22px Manrope, sans-serif";
  ctx.fillText(person.employeeCode, width / 2, afterName + 48);
  const hired = formatHireDate(person.hireDate);
  if (hired) {
    ctx.fillText(`Ingreso ${hired}`, width / 2, afterName + 82);
  }

  const band = 118;
  const bandY = height - band;
  const third = width / 3;
  const brands = [
    { color: BRAND.apolo, label: "APOLO", ink: "#FFFFFF" },
    { color: BRAND.overts, label: "OVERTS", ink: "#1A1A1A" },
    { color: BRAND.valtrom, label: "VALTROM", ink: "#FFFFFF" },
  ];
  brands.forEach((brand, index) => {
    ctx.fillStyle = brand.color;
    ctx.fillRect(index * third, bandY, third + 1, band);
    ctx.fillStyle = brand.ink;
    ctx.font = "800 28px Oswald, Manrope, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(brand.label, index * third + third / 2, bandY + 70);
  });

  return canvasBlob(canvas);
}

function ringText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number
) {
  const letters = text.split("");
  const span = Math.PI * 1.35;
  const start = -Math.PI / 2 - span / 2;
  letters.forEach((letter, index) => {
    const angle = start + (span * index) / Math.max(letters.length - 1, 1);
    ctx.save();
    ctx.translate(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
    ctx.rotate(angle + Math.PI / 2);
    ctx.fillText(letter, 0, 0);
    ctx.restore();
  });
}

export async function renderStaffSeal(person: StaffBadgePerson) {
  const size = 900;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo dibujar el sello.");
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(cx, cy, 430, 0, Math.PI * 2);
  ctx.fillStyle = BRAND.paper;
  ctx.fill();

  ctx.lineWidth = 34;
  ctx.strokeStyle = BRAND.valtrom;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 392, 0, Math.PI * 2);
  ctx.lineWidth = 18;
  ctx.strokeStyle = BRAND.apolo;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 366, 0, Math.PI * 2);
  ctx.lineWidth = 12;
  ctx.strokeStyle = BRAND.overts;
  ctx.stroke();

  ctx.fillStyle = BRAND.valtrom;
  ctx.font = "700 28px Oswald, Manrope, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ringText(ctx, "APOLO   ·   OVERTS   ·   VALTROM   ·   EMPLEADO OFICIAL", cx, cy, 330);

  ctx.fillStyle = BRAND.apolo;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 150);
  ctx.lineTo(cx + 54, cy - 56);
  ctx.lineTo(cx - 54, cy - 56);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = BRAND.ink;
  ctx.font = "800 42px Oswald, Manrope, sans-serif";
  ctx.fillText("EMPLEADO", cx, cy + 20);
  ctx.fillText("OFICIAL", cx, cy + 72);

  ctx.fillStyle = BRAND.mute;
  ctx.font = "600 22px Manrope, sans-serif";
  const lines = wrap(ctx, person.name, 460);
  lines.forEach((line, index) => {
    ctx.fillText(line, cx, cy + 140 + index * 30);
  });

  return canvasBlob(canvas);
}

export async function shareOrSavePng(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: "image/png" });
  if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: filename });
    return "shared" as const;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return "saved" as const;
}
