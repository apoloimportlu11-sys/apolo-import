import type { CustomerSheetFields, CrmCustomer } from "@/lib/logistics/customers";

export type BuiltinSheetKey =
  | "name"
  | "contact_name"
  | "phone"
  | "address"
  | "document_id"
  | "email"
  | "city"
  | "notes";

export type SheetColumn = {
  id: string;
  key: string;
  label: string;
  builtin: boolean;
  width: string;
};

export const BUILTIN_COLUMNS: SheetColumn[] = [
  { id: "name", key: "name", label: "NOMBRE DE ESTABLECIMIENTO", builtin: true, width: "min-w-[220px]" },
  { id: "contact_name", key: "contact_name", label: "CLIENTE", builtin: true, width: "min-w-[180px]" },
  { id: "phone", key: "phone", label: "CELULAR", builtin: true, width: "min-w-[120px]" },
  { id: "address", key: "address", label: "DIRECCION", builtin: true, width: "min-w-[220px]" },
  { id: "document_id", key: "document_id", label: "RUC/DNI", builtin: true, width: "min-w-[130px]" },
  { id: "email", key: "email", label: "EMAIL", builtin: true, width: "min-w-[180px]" },
  { id: "city", key: "city", label: "CIUDAD", builtin: true, width: "min-w-[130px]" },
  { id: "notes", key: "notes", label: "NOTAS", builtin: true, width: "min-w-[180px]" },
];

export const DEFAULT_VISIBLE_KEYS = [
  "name",
  "contact_name",
  "phone",
  "address",
  "document_id",
  "city",
] as const;

const COLS_STORAGE_KEY = "apolo.logistica.clientes.columns.v2";
const DRAFT_STORAGE_KEY = "apolo.logistica.clientes.draft.v1";

export function slugifyColumnKey(label: string) {
  const base = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return base || `col_${Date.now().toString(36)}`;
}

export function loadColumnConfig(): { columns: SheetColumn[]; visibleIds: string[] } {
  if (typeof window === "undefined") {
    return {
      columns: BUILTIN_COLUMNS,
      visibleIds: [...DEFAULT_VISIBLE_KEYS],
    };
  }
  try {
    const raw = localStorage.getItem(COLS_STORAGE_KEY);
    if (!raw) {
      return { columns: BUILTIN_COLUMNS, visibleIds: [...DEFAULT_VISIBLE_KEYS] };
    }
    const parsed = JSON.parse(raw) as {
      custom?: Array<{ id: string; key: string; label: string }>;
      visibleIds?: string[];
    };
    const custom = (parsed.custom || []).map((c) => ({
      id: c.id,
      key: c.key,
      label: c.label.toUpperCase(),
      builtin: false,
      width: "min-w-[150px]",
    }));
    const columns = [...BUILTIN_COLUMNS, ...custom];
    const visibleIds =
      parsed.visibleIds && parsed.visibleIds.length > 0
        ? parsed.visibleIds.filter((id) => columns.some((c) => c.id === id))
        : [...DEFAULT_VISIBLE_KEYS];
    if (!visibleIds.includes("name")) visibleIds.unshift("name");
    return { columns, visibleIds };
  } catch {
    return { columns: BUILTIN_COLUMNS, visibleIds: [...DEFAULT_VISIBLE_KEYS] };
  }
}

export function saveColumnConfig(columns: SheetColumn[], visibleIds: string[]) {
  if (typeof window === "undefined") return;
  const custom = columns
    .filter((c) => !c.builtin)
    .map((c) => ({ id: c.id, key: c.key, label: c.label }));
  localStorage.setItem(
    COLS_STORAGE_KEY,
    JSON.stringify({
      custom,
      visibleIds,
    })
  );
}

export function customerToSheetFields(row: CrmCustomer): CustomerSheetFields {
  return {
    name: row.name || "",
    contact_name: row.contact_name || "",
    phone: row.phone || "",
    address: row.address || "",
    document_id: row.document_id || "",
    email: row.email || "",
    city: row.city || "",
    notes: row.notes || "",
    sheet_extra: row.sheet_extra || {},
  };
}

export function getCellValue(row: CustomerSheetFields, column: SheetColumn): string {
  if (column.builtin) {
    return String(row[column.key as BuiltinSheetKey] || "");
  }
  return String(row.sheet_extra?.[column.key] || "");
}

export function setCellValue(
  row: CustomerSheetFields,
  column: SheetColumn,
  value: string
): CustomerSheetFields {
  if (column.builtin) {
    return { ...row, [column.key]: value };
  }
  return {
    ...row,
    sheet_extra: {
      ...(row.sheet_extra || {}),
      [column.key]: value,
    },
  };
}

/** Validación práctica de RUC/DNI Perú (formato + dígito verificador RUC). */
export function validatePeruDocument(raw: string | null | undefined): {
  ok: boolean;
  kind: "empty" | "dni" | "ruc" | "other" | "invalid";
  message?: string;
} {
  const value = String(raw || "").replace(/\D/g, "");
  if (!value) return { ok: true, kind: "empty" };

  if (value.length === 8) {
    return /^\d{8}$/.test(value)
      ? { ok: true, kind: "dni" }
      : { ok: false, kind: "invalid", message: "DNI inválido" };
  }

  if (value.length === 11) {
    if (!/^(10|15|17|20)\d{9}$/.test(value)) {
      return { ok: false, kind: "invalid", message: "RUC debe iniciar en 10/15/17/20" };
    }
    const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, w, i) => acc + w * Number(value[i]), 0);
    const mod = 11 - (sum % 11);
    const check = mod === 10 ? 0 : mod === 11 ? 1 : mod;
    if (check !== Number(value[10])) {
      return { ok: false, kind: "invalid", message: "RUC con dígito verificador inválido" };
    }
    return { ok: true, kind: "ruc" };
  }

  if (value.length < 8) {
    return { ok: false, kind: "invalid", message: "Documento incompleto" };
  }
  return { ok: true, kind: "other" };
}

export function validatePhonePE(raw: string | null | undefined) {
  const value = String(raw || "").replace(/\D/g, "");
  if (!value) return { ok: true, message: undefined as string | undefined };
  if (/^9\d{8}$/.test(value)) return { ok: true, message: undefined };
  if (/^\d{6,15}$/.test(value)) return { ok: true, message: undefined };
  return { ok: false, message: "Celular inválido" };
}

export type SheetIssue = {
  localId: string;
  rowLabel: string;
  field: string;
  message: string;
  severity: "error" | "warn";
};

export function analyzeSheetRows(
  rows: Array<CustomerSheetFields & { localId: string; id?: string }>
) {
  const issues: SheetIssue[] = [];
  const filled = rows.filter((r) => String(r.name || "").trim() || String(r.phone || "").trim());
  const byDoc = new Map<string, string[]>();
  const byPhone = new Map<string, string[]>();
  const byName = new Map<string, string[]>();
  let withRuc = 0;
  let withDni = 0;
  let missingDoc = 0;
  let missingPhone = 0;
  let missingAddress = 0;
  const cities = new Map<string, number>();

  filled.forEach((row) => {
    const label = row.name || row.contact_name || "Sin nombre";
    if (!row.name?.trim()) {
      issues.push({
        localId: row.localId,
        rowLabel: label,
        field: "name",
        message: "Falta nombre de establecimiento",
        severity: "error",
      });
    }

    const doc = validatePeruDocument(row.document_id);
    if (!doc.ok) {
      issues.push({
        localId: row.localId,
        rowLabel: label,
        field: "document_id",
        message: doc.message || "Documento inválido",
        severity: "error",
      });
    } else if (doc.kind === "ruc") withRuc += 1;
    else if (doc.kind === "dni") withDni += 1;
    else if (doc.kind === "empty") missingDoc += 1;

    const phone = validatePhonePE(row.phone);
    if (!phone.ok) {
      issues.push({
        localId: row.localId,
        rowLabel: label,
        field: "phone",
        message: phone.message || "Celular inválido",
        severity: "warn",
      });
    }
    if (!row.phone?.trim()) missingPhone += 1;
    if (!row.address?.trim()) missingAddress += 1;

    const city = (row.city || "").trim() || "Sin ciudad";
    cities.set(city, (cities.get(city) || 0) + 1);

    const docKey = String(row.document_id || "").replace(/\D/g, "");
    if (docKey) {
      const list = byDoc.get(docKey) || [];
      list.push(row.localId);
      byDoc.set(docKey, list);
    }
    const phoneKey = String(row.phone || "").replace(/\D/g, "");
    if (phoneKey) {
      const list = byPhone.get(phoneKey) || [];
      list.push(row.localId);
      byPhone.set(phoneKey, list);
    }
    const nameKey = String(row.name || "").trim().toLowerCase();
    if (nameKey) {
      const list = byName.get(nameKey) || [];
      list.push(row.localId);
      byName.set(nameKey, list);
    }
  });

  const duplicateLocalIds = new Set<string>();
  for (const list of byDoc.values()) {
    if (list.length > 1) list.forEach((id) => duplicateLocalIds.add(id));
  }
  for (const list of byPhone.values()) {
    if (list.length > 1) list.forEach((id) => duplicateLocalIds.add(id));
  }
  for (const list of byName.values()) {
    if (list.length > 1) list.forEach((id) => duplicateLocalIds.add(id));
  }

  duplicateLocalIds.forEach((localId) => {
    const row = filled.find((r) => r.localId === localId);
    if (!row) return;
    issues.push({
      localId,
      rowLabel: row.name || "Sin nombre",
      field: "duplicate",
      message: "Posible duplicado (RUC/DNI, celular o nombre)",
      severity: "warn",
    });
  });

  const topCities = [...cities.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([city, count]) => ({ city, count }));

  return {
    totalFilled: filled.length,
    withRuc,
    withDni,
    missingDoc,
    missingPhone,
    missingAddress,
    duplicateCount: duplicateLocalIds.size,
    errorCount: issues.filter((i) => i.severity === "error").length,
    warnCount: issues.filter((i) => i.severity === "warn").length,
    topCities,
    issues,
    duplicateLocalIds,
  };
}

export function saveDraft(payload: unknown) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ at: Date.now(), payload }));
  } catch {
    /* ignore quota */
  }
}

export function loadDraft<T>(): { at: number; payload: T } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as { at: number; payload: T };
  } catch {
    return null;
  }
}

export function clearDraft() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(DRAFT_STORAGE_KEY);
}
