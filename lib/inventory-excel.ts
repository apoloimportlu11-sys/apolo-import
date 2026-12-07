export type InventoryMovementSheetRow = {
  createdAt: string;
  product: string;
  brand: string;
  presentation: string;
  reason: string;
  delta: number;
};

const HEADER_FILL = {
  type: "pattern" as const,
  pattern: "solid" as const,
  fgColor: { argb: "FFBDD7EE" },
};

const TITLE_FILL = {
  type: "pattern" as const,
  pattern: "solid" as const,
  fgColor: { argb: "FFFFFFFF" },
};

const BAND_FILL = {
  type: "pattern" as const,
  pattern: "solid" as const,
  fgColor: { argb: "FFDEEBF7" },
};

const THIN_BORDER = {
  top: { style: "thin" as const, color: { argb: "FF9DC3E6" } },
  left: { style: "thin" as const, color: { argb: "FF9DC3E6" } },
  bottom: { style: "thin" as const, color: { argb: "FF9DC3E6" } },
  right: { style: "thin" as const, color: { argb: "FF9DC3E6" } },
};

const HEADERS = ["Fecha", "Hora", "Producto", "Marca", "Presentación", "Motivo", "Cantidad"] as const;

async function loadExcelJS() {
  const mod = await import("exceljs");
  return (mod as { default?: typeof import("exceljs") }).default ?? mod;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function splitStamp(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { day: "", time: "" };
  return {
    day: date.toLocaleDateString("es-EC"),
    time: date.toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" }),
  };
}

export async function downloadInventoryMovementsExcel(
  rows: InventoryMovementSheetRow[],
  options?: { subtitle?: string; filename?: string }
) {
  const ExcelJS = await loadExcelJS();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Apolo";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Movimientos", {
    views: [{ state: "frozen", ySplit: 3 }],
  });

  sheet.mergeCells(1, 1, 1, HEADERS.length);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = "MOVIMIENTOS DE INVENTARIO";
  titleCell.font = { bold: true, color: { argb: "FF1F4E79" }, size: 18, name: "Calibri" };
  titleCell.alignment = { horizontal: "left", vertical: "middle" };
  titleCell.fill = TITLE_FILL;
  sheet.getRow(1).height = 28;

  sheet.mergeCells(2, 1, 2, HEADERS.length);
  const noteCell = sheet.getCell(2, 1);
  noteCell.value = options?.subtitle || `Exportado el ${new Date().toLocaleString("es-EC")}`;
  noteCell.font = { name: "Calibri", size: 11, color: { argb: "FF52525B" } };
  noteCell.alignment = { horizontal: "left", vertical: "middle" };
  sheet.getRow(2).height = 20;

  const headerRow = sheet.getRow(3);
  HEADERS.forEach((label, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = label;
    cell.font = { bold: true, color: { argb: "FF1F4E79" }, size: 11, name: "Calibri" };
    cell.alignment = { horizontal: index === 6 ? "right" : "left", vertical: "middle" };
    cell.fill = HEADER_FILL;
    cell.border = THIN_BORDER;
  });
  headerRow.height = 22;

  rows.forEach((row, index) => {
    const excelRow = sheet.getRow(index + 4);
    const stamp = splitStamp(row.createdAt);
    const values: Array<string | number> = [
      stamp.day,
      stamp.time,
      row.product,
      row.brand,
      row.presentation,
      row.reason,
      row.delta,
    ];
    values.forEach((value, col) => {
      const cell = excelRow.getCell(col + 1);
      cell.value = value;
      cell.font = {
        name: "Calibri",
        size: 11,
        color: { argb: col === 6 ? (row.delta > 0 ? "FF047857" : row.delta < 0 ? "FFC2410C" : "FF52525B") : "FF1F2937" },
      };
      cell.alignment = { vertical: "middle", horizontal: col === 6 ? "right" : "left" };
      cell.border = THIN_BORDER;
      if (index % 2 === 1) cell.fill = BAND_FILL;
      if (col === 6) cell.numFmt = "+#,##0;-#,##0;0";
    });
    excelRow.height = 20;
  });

  sheet.columns = [
    { width: 14 },
    { width: 10 },
    { width: 42 },
    { width: 18 },
    { width: 28 },
    { width: 22 },
    { width: 12 },
  ];
  sheet.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: Math.max(3, rows.length + 3), column: HEADERS.length },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  const bytes =
    buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : new Uint8Array(buffer as ArrayLike<number>);
  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, options?.filename || `movimientos-inventario-${stamp}.xlsx`);
}
