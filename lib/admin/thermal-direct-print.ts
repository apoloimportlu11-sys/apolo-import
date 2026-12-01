/**
 * Impresión directa a térmica BIENEX / genéricas TSPL sin drivers Windows.
 * Usa Web Serial (Bluetooth SPP ya emparejado o USB-serial) o Web Bluetooth (BLE).
 * Chrome / Edge en HTTPS.
 */

export type ThermalLabelJob = {
  code: string;
  brandName: string;
  widthMm?: number;
  heightMm?: number;
  copies?: number;
  /** qr = más fiable en 40×20; code128 = barras 1D. */
  symbology?: "qr" | "code128";
};

export type ThermalTransport = "serial" | "bluetooth";

export function isThermalDirectPrintSupported(): {
  serial: boolean;
  bluetooth: boolean;
} {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return { serial: false, bluetooth: false };
  }
  return {
    serial: "serial" in navigator,
    bluetooth: "bluetooth" in navigator,
  };
}

/** Comandos TSPL para sticker 40×20 (203 dpi ≈ 8 dots/mm). */
export function buildTsplJob(job: ThermalLabelJob): string {
  const w = job.widthMm ?? 40;
  const h = job.heightMm ?? 20;
  const copies = Math.max(1, Math.min(20, Math.floor(job.copies ?? 1)));
  // QR dual: URL completa del producto (cliente → web; admin → inventario).
  // Code128: código interno corto.
  const rawCode = String(job.code || "").replace(/"/g, "");
  const symbology = job.symbology ?? "qr";
  const code = symbology === "qr" ? rawCode.slice(0, 220) : rawCode.slice(0, 20);
  const brand = String(job.brandName || "")
    .replace(/"/g, "")
    .slice(0, 18)
    .toLowerCase();
  const dotsW = Math.round(w * 8);
  const dotsH = Math.round(h * 8);

  // Layout horizontal purista: QR/barras a la izquierda, marca a la derecha.
  let body = "";
  if (symbology === "qr") {
    // Celda 4 → más módulos para URL larga; ~96–128 dots de alto.
    const qrX = 10;
    const qrY = Math.max(6, Math.round((dotsH - 128) / 2));
    body += `QRCODE ${qrX},${qrY},L,4,A,0,"${code}"\r\n`;
    const textX = Math.round(dotsW * 0.48);
    const textY = Math.round(dotsH / 2 - 10);
    body += `TEXT ${textX},${textY},"2",0,1,1,"${brand}"\r\n`;
  } else {
    const barH = Math.min(90, dotsH - 36);
    const barY = 10;
    body += `BARCODE 16,${barY},"128",${barH},0,0,2,2,"${code}"\r\n`;
    body += `TEXT ${Math.round(dotsW / 2 - brand.length * 6)},${barY + barH + 8},"2",0,1,1,"${brand}"\r\n`;
  }

  return [
    `SIZE ${w} mm,${h} mm`,
    `GAP 2 mm,0`,
    `DIRECTION 1`,
    `REFERENCE 0,0`,
    `CLS`,
    body.trimEnd(),
    `PRINT ${copies},1`,
    "",
  ].join("\r\n");
}

async function writeChunks(
  write: (chunk: Uint8Array) => Promise<void>,
  bytes: Uint8Array,
  chunkSize = 180,
  gapMs = 12
) {
  for (let i = 0; i < bytes.length; i += chunkSize) {
    await write(bytes.subarray(i, i + chunkSize));
    if (gapMs > 0 && i + chunkSize < bytes.length) {
      await new Promise((r) => setTimeout(r, gapMs));
    }
  }
}

/** Web Serial: empareja la BIENEX por Bluetooth en Windows y elige el puerto COM. */
export async function printViaWebSerial(
  jobs: ThermalLabelJob[]
): Promise<{ ok: boolean; error?: string; count?: number }> {
  const nav = navigator as Navigator & {
    serial?: {
      requestPort: () => Promise<SerialPortLike>;
    };
  };
  if (!nav.serial) {
    return {
      ok: false,
      error: "Web Serial no disponible. Usa Chrome/Edge en HTTPS.",
    };
  }

  let port: SerialPortLike | null = null;
  try {
    port = await nav.serial.requestPort();
    await port.open({ baudRate: 9600 });
    const writer = port.writable?.getWriter();
    if (!writer) {
      return { ok: false, error: "No se pudo abrir el puerto de la impresora." };
    }

    const encoder = new TextEncoder();
    for (const job of jobs) {
      const payload = encoder.encode(buildTsplJob(job));
      await writeChunks(async (chunk) => {
        await writer.write(chunk);
      }, payload);
      await new Promise((r) => setTimeout(r, 80));
    }
    writer.releaseLock();
    return { ok: true, count: jobs.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Impresión cancelada.";
    if (/No port selected|User cancelled|NotFoundError/i.test(message)) {
      return { ok: false, error: "No elegiste puerto. Empareja la BIENEX por Bluetooth y vuelve a intentar." };
    }
    return { ok: false, error: message };
  } finally {
    try {
      await port?.close();
    } catch {
      // ignore
    }
  }
}

type SerialPortLike = {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  writable?: { getWriter: () => { write: (d: Uint8Array) => Promise<void>; releaseLock: () => void } };
};

/** Web Bluetooth BLE: intenta encontrar una característica de escritura. */
export async function printViaWebBluetooth(
  jobs: ThermalLabelJob[]
): Promise<{ ok: boolean; error?: string; count?: number }> {
  const nav = navigator as Navigator & {
    bluetooth?: {
      requestDevice: (opts: object) => Promise<BluetoothDeviceLike>;
    };
  };
  if (!nav.bluetooth) {
    return {
      ok: false,
      error: "Web Bluetooth no disponible. Usa Chrome/Edge en HTTPS o prueba «Puerto serie».",
    };
  }

  try {
    const device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: [
        "0000ff00-0000-1000-8000-00805f9b34fb",
        "0000ffe0-0000-1000-8000-00805f9b34fb",
        "000018f0-0000-1000-8000-00805f9b34fb",
        0xff00,
        0xffe0,
        0x18f0,
      ],
    });
    const server = await device.gatt?.connect();
    if (!server) return { ok: false, error: "No se pudo conectar por Bluetooth." };

    const services = await server.getPrimaryServices();
    let writerChar: BluetoothRemoteGATTCharacteristicLike | null = null;
    for (const service of services) {
      const chars = await service.getCharacteristics();
      writerChar =
        chars.find(
          (c) => c.properties.writeWithoutResponse || c.properties.write
        ) || null;
      if (writerChar) break;
    }
    if (!writerChar) {
      try {
        device.gatt?.disconnect();
      } catch {
        // ignore
      }
      return {
        ok: false,
        error:
          "La impresora BLE no expone escritura conocida. Emparéjala en Windows y usa «Puerto serie».",
      };
    }

    const encoder = new TextEncoder();
    const canNoResp = Boolean(writerChar.properties.writeWithoutResponse);
    for (const job of jobs) {
      const payload = encoder.encode(buildTsplJob(job));
      await writeChunks(async (chunk) => {
        const copy = Uint8Array.from(chunk);
        if (canNoResp && writerChar!.writeValueWithoutResponse) {
          await writerChar!.writeValueWithoutResponse(copy);
        } else {
          await writerChar!.writeValue(copy);
        }
      }, payload, 160, 16);
      await new Promise((r) => setTimeout(r, 100));
    }

    try {
      device.gatt?.disconnect();
    } catch {
      // ignore
    }
    return { ok: true, count: jobs.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Bluetooth cancelado.";
    if (/User cancelled|NotFoundError|cancel/i.test(message)) {
      return { ok: false, error: "No elegiste dispositivo Bluetooth." };
    }
    return { ok: false, error: message };
  }
}

type BluetoothDeviceLike = {
  gatt?: {
    connect: () => Promise<{ getPrimaryServices: () => Promise<BluetoothRemoteGATTServiceLike[]> }>;
    disconnect: () => void;
  };
};

type BluetoothRemoteGATTServiceLike = {
  getCharacteristics: () => Promise<BluetoothRemoteGATTCharacteristicLike[]>;
};

type BluetoothRemoteGATTCharacteristicLike = {
  properties: { write?: boolean; writeWithoutResponse?: boolean };
  writeValue: (v: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (v: BufferSource) => Promise<void>;
};

export async function printThermalDirect(
  jobs: ThermalLabelJob[],
  transport: ThermalTransport = "serial"
): Promise<{ ok: boolean; error?: string; count?: number }> {
  if (!jobs.length) return { ok: false, error: "No hay etiquetas para imprimir." };
  if (transport === "bluetooth") return printViaWebBluetooth(jobs);
  return printViaWebSerial(jobs);
}
