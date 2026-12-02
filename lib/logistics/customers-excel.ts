import type { CustomerSheetFields } from "@/lib/logistics/customers";
import {
  BUILTIN_COLUMNS,
  customerToSheetFields,
  getCellValue,
  type SheetColumn,
} from "@/lib/logistics/customers-sheet";
import type { CrmCustomer } from "@/lib/logistics/customers";

export { customerToSheetFields };

export const CUSTOMER_SHEET_HEADERS = BUILTIN_COLUMNS.map((c) => c.label);

async function loadExcelJS() {
  const mod = await import("exceljs");
  return (mod as { default?: typeof import("exceljs") }).default ?? mod;
}

/** Colores del Excel CLIENTES del negocio */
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

function normalizeHeader(value: unknown) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function cellText(value: unknown) {
  if (value == null) return "";
  if (typeof value === "object" && value !== null && "text" in value) {
    return String((value as { text?: string }).text || "").trim();
  }
  if (typeof value === "number") return String(value);
  return String(value).trim();
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function mapHeaderToColumn(
  header: string,
  columns: SheetColumn[]
): SheetColumn | null {
  const h = normalizeHeader(header);
  const exact = columns.find((c) => normalizeHeader(c.label) === h);
  if (exact) return exact;

  if (h.includes("ESTABLECIMIENTO") || h === "NEGOCIO" || h === "RAZON SOCIAL") {
    return columns.find((c) => c.key === "name") || null;
  }
  if (h === "CLIENTE" || h.includes("CONTACTO")) {
    return columns.find((c) => c.key === "contact_name") || null;
  }
  if (h.includes("CELULAR") || h.includes("TELEFONO") || h === "WHATSAPP") {
    return columns.find((c) => c.key === "phone") || null;
  }
  if (h.includes("DIRECCION")) return columns.find((c) => c.key === "address") || null;
  if (h === "ZONA" || h.includes("SECTOR") || h.includes("RUTA COMERCIAL")) {
    return columns.find((c) => c.key === "zone") || null;
  }
  if (h.includes("RUC") || h.includes("DNI") || h.includes("DOCUMENTO")) {
    return columns.find((c) => c.key === "document_id") || null;
  }
  if (h.includes("EMAIL") || h.includes("CORREO")) {
    return columns.find((c) => c.key === "email") || null;
  }
  if (h.includes("CIUDAD") || h.includes("PROVINCIA")) {
    return columns.find((c) => c.key === "city") || null;
  }
  if (h.includes("NOTA") || h.includes("OBS")) {
    return columns.find((c) => c.key === "notes") || null;
  }
  return columns.find((c) => normalizeHeader(c.label) === h || c.key.toUpperCase() === h) || null;
}

export async function buildCustomersWorkbook(
  rows: Array<CustomerSheetFields>,
  options?: { title?: string; columns?: SheetColumn[] }
) {
  const columns = options?.columns?.length ? options.columns : BUILTIN_COLUMNS.slice(0, 6);
  const ExcelJS = await loadExcelJS();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Apolo Logística";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(options?.title || "CLIENTES", {
    views: [{ state: "frozen", ySplit: 2 }],
  });

  const lastCol = columns.length;
  sheet.mergeCells(1, 1, 1, lastCol);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = options?.title || "CLIENTES";
  titleCell.font = { bold: true, color: { argb: "FF1F4E79" }, size: 22, name: "Arial Black" };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  titleCell.fill = TITLE_FILL;
  sheet.getRow(1).height = 36;

  const headerRow = sheet.getRow(2);
  columns.forEach((column, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = column.label;
    cell.font = { bold: true, color: { argb: "FF1F4E79" }, size: 11, name: "Calibri" };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.fill = HEADER_FILL;
    cell.border = THIN_BORDER;
  });
  headerRow.height = 24;

  rows.forEach((row, index) => {
    const excelRow = sheet.getRow(index + 3);
    columns.forEach((column, col) => {
      const cell = excelRow.getCell(col + 1);
      cell.value = getCellValue(row, column);
      cell.font = { name: "Calibri", size: 11, color: { argb: "FF1F2937" } };
      cell.alignment = {
        vertical: "middle",
        horizontal: column.key === "phone" || column.key === "document_id" ? "center" : "left",
        wrapText: true,
      };
      cell.border = THIN_BORDER;
      if (index % 2 === 1) cell.fill = BAND_FILL;
    });
    excelRow.height = 20;
  });

  sheet.columns = columns.map((c) => ({ key: c.key, width: 18 }));
  sheet.autoFilter = {
    from: { row: 2, column: 1 },
    to: { row: Math.max(2, rows.length + 2), column: lastCol },
  };

  return workbook;
}

export async function downloadCustomersExcel(
  rows: Array<CustomerSheetFields>,
  options?: { filename?: string; title?: string; columns?: SheetColumn[] }
) {
  const workbook = await buildCustomersWorkbook(rows, {
    title: options?.title || "CLIENTES",
    columns: options?.columns,
  });
  const buffer = await workbook.xlsx.writeBuffer();
  const bytes =
    buffer instanceof ArrayBuffer
      ? new Uint8Array(buffer)
      : new Uint8Array(buffer as ArrayLike<number>);
  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, options?.filename || `clientes-apolo-${stamp}.xlsx`);
}

export async function downloadCustomersTemplate(columns?: SheetColumn[]) {
  const cols = columns?.length ? columns : BUILTIN_COLUMNS;
  const sample: CustomerSheetFields = {
    name: "Invertel Peru",
    contact_name: "",
    phone: "",
    address: "Av. M. Castilla 1378",
    zone: "Hambo",
    document_id: "20604515816",
    email: "",
    city: "",
    notes: "",
    sheet_extra: {},
  };
  cols
    .filter((c) => !c.builtin)
    .forEach((c) => {
      sample.sheet_extra = { ...(sample.sheet_extra || {}), [c.key]: "" };
    });

  const emptyRow = (): CustomerSheetFields => ({
    name: "",
    contact_name: "",
    phone: "",
    address: "",
    zone: "",
    document_id: "",
    email: "",
    city: "",
    notes: "",
    sheet_extra: {},
  });

  await downloadCustomersExcel([sample, emptyRow(), emptyRow()], {
    title: "CLIENTES",
    filename: "plantilla-clientes-apolo.xlsx",
    columns: cols,
  });
}

export function downloadCustomersCsv(
  rows: Array<CustomerSheetFields>,
  columns?: SheetColumn[],
  filename?: string
) {
  const cols = columns?.length ? columns : BUILTIN_COLUMNS.slice(0, 6);
  const escape = (value: string) => {
    const v = value.replace(/"/g, '""');
    return /[",\n;]/.test(v) ? `"${v}"` : v;
  };
  const lines = [
    cols.map((c) => c.label).join(","),
    ...rows.map((row) => cols.map((c) => escape(getCellValue(row, c))).join(",")),
  ];
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(
    new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" }),
    filename || `clientes-apolo-${stamp}.csv`
  );
}

export function parseClipboardMatrix(text: string): string[][] {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((line, index, arr) => !(index === arr.length - 1 && line === ""))
    .map((line) => {
      if (line.includes("\t")) return line.split("\t");
      if (line.includes(";")) return line.split(";");
      return line.split(",");
    })
    .map((cols) => cols.map((c) => c.trim()));
}

function applyMappedRow(
  cols: string[],
  mapped: Array<SheetColumn | null>
): CustomerSheetFields {
  const draft: CustomerSheetFields = {
    name: "",
    contact_name: "",
    phone: "",
    address: "",
    zone: "",
    document_id: "",
    email: "",
    city: "",
    notes: "",
    sheet_extra: {},
  };
  mapped.forEach((column, index) => {
    if (!column) return;
    const value = cols[index] || "";
    if (column.builtin) {
      (draft as Record<string, unknown>)[column.key] = value;
    } else {
      draft.sheet_extra = { ...(draft.sheet_extra || {}), [column.key]: value };
    }
  });
  if (!draft.name && draft.contact_name) draft.name = draft.contact_name;
  return draft;
}

export function parseCustomersClipboard(
  text: string,
  columns: SheetColumn[] = BUILTIN_COLUMNS
): CustomerSheetFields[] {
  const matrix = parseClipboardMatrix(text);
  if (matrix.length === 0) return [];

  const firstMapped = matrix[0].map((h) => mapHeaderToColumn(h, columns));
  const hasHeader = firstMapped.filter(Boolean).length >= 2;
  const data = hasHeader ? matrix.slice(1) : matrix;
  const map = hasHeader
    ? firstMapped
    : columns.slice(0, matrix[0]?.length || columns.length);

  const out: CustomerSheetFields[] = [];
  for (const cols of data) {
    const draft = applyMappedRow(cols, map);
    const hasData = Object.values(draft).some((v) =>
      typeof v === "string" ? v.trim() : v && Object.keys(v).length > 0
    );
    if (!hasData) continue;
    out.push(draft);
  }
  return out;
}

export async function parseCustomersExcelFile(
  file: File,
  columns: SheetColumn[] = BUILTIN_COLUMNS
): Promise<CustomerSheetFields[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt")) {
    const text = await file.text();
    return parseCustomersClipboard(text, columns);
  }

  const ExcelJS = await loadExcelJS();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  let headerRowIndex = 1;
  let fieldMap: Array<SheetColumn | null> = [];

  for (let r = 1; r <= Math.min(10, sheet.rowCount); r++) {
    const row = sheet.getRow(r);
    const values = Array.from({ length: Math.max(columns.length, 12) }, (_, i) =>
      normalizeHeader(row.getCell(i + 1).value)
    );
    const mapped = values.map((h) => mapHeaderToColumn(h, columns));
    if (mapped.filter(Boolean).length >= 2) {
      headerRowIndex = r;
      fieldMap = mapped;
      break;
    }
  }

  if (fieldMap.filter(Boolean).length < 2) {
    fieldMap = columns;
    headerRowIndex = 0;
  }

  const out: CustomerSheetFields[] = [];
  for (let r = headerRowIndex + 1; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const cols = fieldMap.map((_, index) => cellText(row.getCell(index + 1).value));
    if (cols.every((c) => !c)) continue;
    const draft = applyMappedRow(cols, fieldMap);
    out.push(draft);
  }
  return out;
}

export type { CrmCustomer };
