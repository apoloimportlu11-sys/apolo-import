"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownAZ,
  ArrowLeft,
  ArrowUpAZ,
  Columns3,
  Copy,
  Download,
  FileDown,
  FileSpreadsheet,
  Loader2,
  Plus,
  RefreshCw,
  Rows3,
  Save,
  Search,
  Trash2,
  Undo2,
  Upload,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  fetchCrmCustomers,
  isLogisticsSchemaMissing,
  softDeleteCrmCustomer,
  upsertCrmCustomerSheetRows,
  type CrmCustomer,
  type CustomerSheetFields,
} from "@/lib/logistics/customers";
import {
  analyzeSheetRows,
  clearDraft,
  getCellValue,
  loadColumnConfig,
  loadDraft,
  saveColumnConfig,
  saveDraft,
  setCellValue,
  slugifyColumnKey,
  validatePeruDocument,
  type SheetColumn,
  customerToSheetFields,
} from "@/lib/logistics/customers-sheet";
import {
  downloadCustomersCsv,
  downloadCustomersExcel,
  downloadCustomersTemplate,
  parseClipboardMatrix,
  parseCustomersClipboard,
  parseCustomersExcelFile,
} from "@/lib/logistics/customers-excel";

type SheetRow = CustomerSheetFields & {
  localId: string;
  id?: string;
  dirty: boolean;
};

type SortKey = string | null;
type SortDir = "asc" | "desc";
type ImportMode = "append" | "replace";

const EMPTY_FIELDS: CustomerSheetFields = {
  name: "",
  contact_name: "",
  phone: "",
  address: "",
  document_id: "",
  email: "",
  city: "",
  notes: "",
  sheet_extra: {},
};

let localSeq = 0;
function makeLocalId() {
  localSeq += 1;
  return `tmp-${localSeq}`;
}

function toSheetRow(customer: CrmCustomer): SheetRow {
  return {
    localId: customer.id,
    id: customer.id,
    ...customerToSheetFields(customer),
    dirty: false,
  };
}

function blankRows(count: number): SheetRow[] {
  return Array.from({ length: count }, () => ({
    localId: makeLocalId(),
    ...EMPTY_FIELDS,
    sheet_extra: {},
    dirty: false,
  }));
}

function rowSnapshot(row: SheetRow, columns: SheetColumn[]) {
  return columns.map((c) => getCellValue(row, c).trim()).join("|");
}

function isRowEmpty(row: SheetRow, columns: SheetColumn[]) {
  return !rowSnapshot(row, columns).replace(/\|/g, "").trim();
}

function markDirty(row: SheetRow, baseline: Record<string, string>, columns: SheetColumn[]): SheetRow {
  const snap = rowSnapshot(row, columns);
  const original = baseline[row.localId];
  return {
    ...row,
    dirty: original ? snap !== original : !isRowEmpty(row, columns),
  };
}

function friendlyError(err: unknown, fallback: string) {
  const msg = String((err as { message?: string })?.message || "");
  if (/failed to fetch|networkerror|load failed|unable to reach|err_connection|timeout/i.test(msg)) {
    return "No se pudo conectar con la base de datos. Revisa tu conexión e inténtalo de nuevo.";
  }
  return msg || fallback;
}

function focusCell(rowIndex: number, colIndex: number) {
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLInputElement>(`[data-cell="${rowIndex}-${colIndex}"]`);
    el?.focus();
    el?.select();
  });
}

export default function ClientesLogisticaPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, userId } = useAdminRole();
  const canManage = role === "admin" || role === "supervisor" || role === "vendor";
  const fileRef = useRef<HTMLInputElement>(null);
  const activeCellRef = useRef<{ row: number; col: number } | null>(null);

  const [columns, setColumns] = useState<SheetColumn[]>([]);
  const [visibleIds, setVisibleIds] = useState<string[]>([]);
  const [rows, setRows] = useState<SheetRow[]>([]);
  const [baseline, setBaseline] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<SheetRow[][]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(true);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [autoSaveError, setAutoSaveError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [importMode, setImportMode] = useState<ImportMode>("append");
  const [addCount, setAddCount] = useState(5);
  const [newColLabel, setNewColLabel] = useState("");
  const [showColsPanel, setShowColsPanel] = useState(false);
  const [showStats, setShowStats] = useState(true);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [schemaHint, setSchemaHint] = useState("supabase_logistics_customers_sheet.sql");
  const savingRef = useRef(false);
  const rowsRef = useRef<SheetRow[]>([]);
  const visibleColumnsRef = useRef<SheetColumn[]>([]);

  const visibleColumns = useMemo(
    () => columns.filter((c) => visibleIds.includes(c.id)),
    [columns, visibleIds]
  );

  rowsRef.current = rows;
  visibleColumnsRef.current = visibleColumns;

  useEffect(() => {
    const cfg = loadColumnConfig();
    setColumns(cfg.columns);
    setVisibleIds(cfg.visibleIds);
  }, []);

  useEffect(() => {
    if (columns.length === 0) return;
    saveColumnConfig(columns, visibleIds);
  }, [columns, visibleIds]);

  const dirtyCount = useMemo(
    () => rows.filter((r) => r.dirty && !isRowEmpty(r, visibleColumns)).length,
    [rows, visibleColumns]
  );

  const analysis = useMemo(() => analyzeSheetRows(rows), [rows]);

  const pushHistory = useCallback((current: SheetRow[]) => {
    setHistory((prev) => [...prev.slice(-24), current.map((r) => ({ ...r, sheet_extra: { ...(r.sheet_extra || {}) } }))]);
  }, []);

  const applyRows = useCallback(
    (updater: (prev: SheetRow[]) => SheetRow[], recordHistory = true) => {
      setRows((prev) => {
        if (recordHistory) pushHistory(prev);
        return updater(prev);
      });
    },
    [pushHistory]
  );

  const filteredRows = useMemo(() => {
    let list = rows;
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter((row) => {
        const blob = visibleColumns
          .map((c) => getCellValue(row, c))
          .join(" ")
          .toLowerCase();
        return blob.includes(q);
      });
    }
    if (onlyIssues) {
      const issueIds = new Set(analysis.issues.map((i) => i.localId));
      list = list.filter((r) => issueIds.has(r.localId) || analysis.duplicateLocalIds.has(r.localId));
    }
    if (sortKey) {
      const col = columns.find((c) => c.key === sortKey || c.id === sortKey);
      list = [...list].sort((a, b) => {
        const av = (col ? getCellValue(a, col) : "").toLowerCase();
        const bv = (col ? getCellValue(b, col) : "").toLowerCase();
        if (av < bv) return sortDir === "asc" ? -1 : 1;
        if (av > bv) return sortDir === "asc" ? 1 : -1;
        return 0;
      });
    }
    return list;
  }, [rows, query, sortKey, sortDir, onlyIssues, analysis, visibleColumns, columns]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const customers = await fetchCrmCustomers(supabase, {
        role,
        userId,
        limit: 5000,
      });
      const mapped = customers.map(toSheetRow);
      const next = mapped.length > 0 ? [...mapped, ...blankRows(10)] : blankRows(20);
      const base: Record<string, string> = {};
      const cols = loadColumnConfig().columns;
      mapped.forEach((row) => {
        base[row.localId] = rowSnapshot(row, cols);
      });
      setBaseline(base);
      setRows(next);
      setSelected(new Set());
      setHistory([]);
      setSchemaMissing(false);
      clearDraft();
    } catch (e: unknown) {
      const err = e as { message?: string };
      const msg = err.message || "";
      if (isLogisticsSchemaMissing(err) || /contact_name|sheet_extra|document_id|customers/i.test(msg)) {
        setSchemaMissing(true);
        setSchemaHint(
          /sheet_extra|contact_name/i.test(msg)
            ? "supabase_logistics_customers_sheet.sql"
            : "supabase_logistics_crm_field.sql"
        );
        setRows(blankRows(20));
        setBaseline({});
      } else {
        toast.error(friendlyError(e, "No se pudieron cargar clientes"));
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, role, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Borrador local automático
  useEffect(() => {
    if (loading || dirtyCount === 0) return;
    const t = window.setTimeout(() => {
      saveDraft({
        rows: rows.filter((r) => r.dirty || !isRowEmpty(r, visibleColumns)).slice(0, 3000),
        visibleIds,
        columns: columns.filter((c) => !c.builtin),
      });
    }, 1200);
    return () => window.clearTimeout(t);
  }, [rows, dirtyCount, loading, visibleColumns, visibleIds, columns]);

  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (dirtyCount > 0) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirtyCount]);

  const draftAskedRef = useRef(false);
  useEffect(() => {
    if (loading || draftAskedRef.current) return;
    draftAskedRef.current = true;
    const draft = loadDraft<{ rows: SheetRow[] }>();
    if (!draft?.payload?.rows?.length) return;
    const ageMin = (Date.now() - draft.at) / 60000;
    if (ageMin > 180) {
      clearDraft();
      return;
    }
    const restore = window.confirm(
      `Hay un borrador local de hace ${Math.max(1, Math.round(ageMin))} min. ¿Restaurar cambios no guardados?`
    );
    if (restore) {
      setRows([...draft.payload.rows, ...blankRows(5)]);
      toast.message("Borrador restaurado. Se guardará automáticamente.");
    } else {
      clearDraft();
    }
  }, [loading]);

  useEffect(() => {
    function onGlobalKey(event: globalThis.KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        document.getElementById("clientes-save-btn")?.click();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        const tag = (event.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        event.preventDefault();
        document.getElementById("clientes-undo-btn")?.click();
      }
    }
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, []);

  const updateCell = useCallback(
    (localId: string, column: SheetColumn, value: string) => {
      applyRows((prev) =>
        prev.map((row) => {
          if (row.localId !== localId) return row;
          return markDirty(setCellValue(row, column, value) as SheetRow, baseline, visibleColumns);
        }), false
      );
    },
    [applyRows, baseline, visibleColumns]
  );

  function undo() {
    setHistory((prev) => {
      if (prev.length === 0) {
        toast.message("No hay cambios para deshacer");
        return prev;
      }
      const copy = [...prev];
      const last = copy.pop()!;
      setRows(last);
      setSelected(new Set());
      toast.message("Cambio deshecho");
      return copy;
    });
  }

  function addRows(count = addCount) {
    const n = Math.max(1, Math.min(200, Number(count) || 1));
    applyRows((prev) => [...prev, ...blankRows(n)]);
    toast.success(`${n} fila(s) agregada(s)`);
  }

  function insertBelowSelected() {
    applyRows((prev) => {
      if (selected.size === 0) return [...prev, ...blankRows(1)];
      const next = [...prev];
      const indexes = next
        .map((r, i) => (selected.has(r.localId) ? i : -1))
        .filter((i) => i >= 0)
        .sort((a, b) => b - a);
      indexes.forEach((idx) => next.splice(idx + 1, 0, ...blankRows(1)));
      return next;
    });
  }

  function duplicateSelected() {
    if (selected.size === 0) {
      toast.message("Selecciona filas para duplicar");
      return;
    }
    applyRows((prev) => {
      const next: SheetRow[] = [];
      for (const row of prev) {
        next.push(row);
        if (selected.has(row.localId) && !isRowEmpty(row, visibleColumns)) {
          next.push(
            markDirty(
              {
                localId: makeLocalId(),
                name: row.name,
                contact_name: row.contact_name,
                phone: row.phone,
                address: row.address,
                document_id: row.document_id,
                email: row.email,
                city: row.city,
                notes: row.notes,
                sheet_extra: { ...(row.sheet_extra || {}) },
                dirty: true,
              },
              baseline,
              visibleColumns
            )
          );
        }
      }
      return [...next, ...blankRows(2)];
    });
    toast.success("Filas duplicadas");
  }

  function addCustomColumn() {
    const label = newColLabel.trim().toUpperCase();
    if (!label) {
      toast.message("Escribe el nombre de la columna");
      return;
    }
    const key = slugifyColumnKey(label);
    if (columns.some((c) => c.key === key || c.label === label)) {
      toast.error("Esa columna ya existe");
      return;
    }
    const col: SheetColumn = {
      id: `custom-${key}`,
      key,
      label,
      builtin: false,
      width: "min-w-[150px]",
    };
    setColumns((prev) => [...prev, col]);
    setVisibleIds((prev) => [...prev, col.id]);
    setNewColLabel("");
    toast.success(`Columna "${label}" agregada`);
  }

  function removeCustomColumn(id: string) {
    const col = columns.find((c) => c.id === id);
    if (!col || col.builtin) return;
    if (!window.confirm(`¿Eliminar columna "${col.label}"? Los valores locales se quitarán de la hoja.`)) {
      return;
    }
    setColumns((prev) => prev.filter((c) => c.id !== id));
    setVisibleIds((prev) => prev.filter((v) => v !== id));
    applyRows((prev) =>
      prev.map((row) => {
        const extra = { ...(row.sheet_extra || {}) };
        delete extra[col.key];
        return markDirty({ ...row, sheet_extra: extra }, baseline, visibleColumns);
      })
    );
  }

  function toggleColumnVisible(id: string) {
    if (id === "name") {
      toast.message("La columna de establecimiento siempre permanece visible");
      return;
    }
    setVisibleIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSort(key: string) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  const saveDirty = useCallback(
    async (options?: { silent?: boolean; source?: "manual" | "auto" }) => {
      const silent = Boolean(options?.silent);
      if (!canManage || schemaMissing) return 0;
      if (savingRef.current) return 0;

      const currentRows = rowsRef.current;
      const cols = visibleColumnsRef.current;
      const pending = currentRows.filter(
        (r) => r.dirty && !isRowEmpty(r, cols) && Boolean(r.name?.trim())
      );

      if (pending.length === 0) {
        if (!silent) {
          const missingName = currentRows.some((r) => r.dirty && !isRowEmpty(r, cols) && !r.name?.trim());
          toast.message(
            missingName
              ? "Completa el nombre de establecimiento para guardar"
              : "No hay cambios por guardar"
          );
        }
        return 0;
      }

      if (!silent) {
        const hardErrors = pending.filter((r) => !validatePeruDocument(r.document_id).ok);
        if (hardErrors.length > 0) {
          const go = window.confirm(
            `Hay ${hardErrors.length} documento(s) RUC/DNI con formato dudoso. ¿Guardar de todos modos?`
          );
          if (!go) return 0;
        }
      }

      savingRef.current = true;
      setSaving(true);
      const pendingSnap = new Map(pending.map((r) => [r.localId, rowSnapshot(r, cols)]));
      try {
        const saved = await upsertCrmCustomerSheetRows(
          supabase,
          pending.map((r) => ({
            localId: r.localId,
            id: r.id,
            name: r.name,
            contact_name: r.contact_name,
            phone: r.phone,
            address: r.address,
            document_id: r.document_id,
            email: r.email,
            city: r.city,
            notes: r.notes,
            sheet_extra: r.sheet_extra || {},
          }))
        );

        const byLocalId = new Map(
          saved
            .filter((s) => s.localId)
            .map((s) => [String(s.localId), s.customer] as const)
        );

        setRows((prev) => {
          const next = prev.map((row) => {
            const customer = byLocalId.get(row.localId);
            if (!customer) return row;
            const snapAtSave = pendingSnap.get(row.localId);
            const currentSnap = rowSnapshot(row, cols);
            // Si el usuario siguió editando durante el guardado, conserva cambios y deja dirty
            if (snapAtSave && currentSnap !== snapAtSave) {
              return { ...row, id: customer.id, dirty: true };
            }
            return {
              ...toSheetRow(customer),
              localId: row.localId, // no cambiar key de React / foco
              dirty: false,
            };
          });
          const base: Record<string, string> = {};
          next.forEach((row) => {
            if (row.id && !row.dirty) base[row.localId] = rowSnapshot(row, cols);
          });
          setBaseline((prevBase) => ({ ...prevBase, ...base }));
          return next;
        });

        clearDraft();
        setLastSavedAt(Date.now());
        setAutoSaveError(null);
        if (silent) {
          toast.success(`Guardado automático · ${saved.length}`, { duration: 1600 });
        } else {
          toast.success(`${saved.length} cliente(s) guardado(s)`);
        }
        return saved.length;
      } catch (e: unknown) {
        const err = e as { message?: string };
        const msg = String(err?.message || "");
        if (isLogisticsSchemaMissing(err) || /sheet_extra|contact_name|document_id/i.test(msg)) {
          setSchemaMissing(true);
          setSchemaHint("supabase_logistics_customers_sheet.sql");
          toast.error("Falta ejecutar la migración SQL de clientes (sheet_extra)");
        } else {
          const friendly = friendlyError(e, "No se pudo guardar");
          setAutoSaveError(friendly);
          toast.error(friendly);
        }
        return 0;
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [canManage, schemaMissing, supabase]
  );

  // Autoguardado en BD al editar / pegar / importar
  useEffect(() => {
    if (!autoSaveEnabled || !canManage || schemaMissing || loading) return;
    if (dirtyCount === 0) return;
    const t = window.setTimeout(() => {
      void saveDirty({ silent: true, source: "auto" });
    }, 1500);
    return () => window.clearTimeout(t);
  }, [autoSaveEnabled, canManage, schemaMissing, loading, dirtyCount, rows, saveDirty]);

  async function removeRow(row: SheetRow) {
    if (!canManage) return;
    if (!row.id) {
      applyRows((prev) => prev.filter((r) => r.localId !== row.localId));
      return;
    }
    if (!window.confirm(`¿Archivar cliente "${row.name || "sin nombre"}"?`)) return;
    try {
      await softDeleteCrmCustomer(supabase, row.id);
      toast.success("Cliente archivado");
      await load();
    } catch (e: unknown) {
      toast.error(friendlyError(e, "No se pudo archivar"));
    }
  }

  async function removeSelected() {
    if (!canManage || selected.size === 0) return;
    const chosen = rows.filter((r) => selected.has(r.localId));
    const unsaved = chosen.filter((r) => !r.id);
    const saved = chosen.filter((r) => r.id);
    if (unsaved.length > 0) {
      applyRows((prev) => prev.filter((r) => !selected.has(r.localId) || Boolean(r.id)));
    }
    if (saved.length > 0) {
      if (!window.confirm(`¿Archivar ${saved.length} cliente(s) guardado(s)?`)) return;
      try {
        for (const row of saved) {
          if (row.id) await softDeleteCrmCustomer(supabase, row.id);
        }
        toast.success(`${saved.length} archivado(s)`);
        await load();
      } catch (e: unknown) {
        toast.error(friendlyError(e, "No se pudo archivar"));
      }
      return;
    }
    setSelected(new Set());
  }

  function rowsForExport(onlySelected: boolean) {
    const source = onlySelected
      ? rows.filter((r) => selected.has(r.localId) && !isRowEmpty(r, visibleColumns))
      : rows.filter((r) => !isRowEmpty(r, visibleColumns));
    return source.map((r) => ({
      name: r.name.trim(),
      contact_name: (r.contact_name || "").trim(),
      phone: (r.phone || "").trim(),
      address: (r.address || "").trim(),
      document_id: (r.document_id || "").trim(),
      email: (r.email || "").trim(),
      city: (r.city || "").trim(),
      notes: (r.notes || "").trim(),
      sheet_extra: r.sheet_extra || {},
    }));
  }

  async function onExport(format: "xlsx" | "csv", onlySelected = false) {
    const exportRows = rowsForExport(onlySelected);
    if (exportRows.length === 0) {
      toast.message("No hay datos para exportar");
      return;
    }
    setExporting(true);
    try {
      if (format === "csv") downloadCustomersCsv(exportRows, visibleColumns);
      else await downloadCustomersExcel(exportRows, { title: "CLIENTES", columns: visibleColumns });
      toast.success(`${format.toUpperCase()} listo (${exportRows.length})`);
    } catch (e: unknown) {
      toast.error(friendlyError(e, "No se pudo exportar"));
    } finally {
      setExporting(false);
    }
  }

  function mergeImported(parsed: CustomerSheetFields[]) {
    applyRows((prev) => {
      const incoming = parsed.map((item) =>
        markDirty(
          {
            localId: makeLocalId(),
            name: item.name || "",
            contact_name: item.contact_name || "",
            phone: item.phone || "",
            address: item.address || "",
            document_id: item.document_id || "",
            email: item.email || "",
            city: item.city || "",
            notes: item.notes || "",
            sheet_extra: item.sheet_extra || {},
            dirty: true,
          },
          {},
          visibleColumns
        )
      );
      if (importMode === "replace") {
        return [...prev.filter((r) => r.id), ...incoming, ...blankRows(8)];
      }
      return [...prev.filter((r) => !isRowEmpty(r, visibleColumns) || r.id), ...incoming, ...blankRows(8)];
    });
  }

  async function onImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !canManage) return;
    try {
      const parsed = await parseCustomersExcelFile(file, columns);
      if (parsed.length === 0) {
        toast.message("El archivo no tiene filas");
        return;
      }
      mergeImported(parsed);
      toast.success(`${parsed.length} fila(s) importada(s)`);
    } catch (e: unknown) {
      toast.error(friendlyError(e, "No se pudo importar"));
    }
  }

  function pasteMatrixAt(matrix: string[][], startRow: number, startCol: number) {
    applyRows((prev) => {
      const next: SheetRow[] = prev.map((r) => ({
        ...r,
        sheet_extra: { ...(r.sheet_extra || {}) },
      }));
      const needed = startRow + matrix.length - next.length;
      if (needed > 0) next.push(...blankRows(needed));
      matrix.forEach((cols, rOffset) => {
        const idx = startRow + rOffset;
        let row: SheetRow | undefined = next[idx];
        if (!row) return;
        cols.forEach((value, cOffset) => {
          const column = visibleColumns[startCol + cOffset];
          if (!column) return;
          row = {
            ...row!,
            ...setCellValue(row!, column, value),
            localId: row!.localId,
            id: row!.id,
            dirty: row!.dirty,
          };
        });
        next[idx] = markDirty(row, baseline, visibleColumns);
      });
      return next;
    });
  }

  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    if (!canManage || schemaMissing) return;
    const text = event.clipboardData.getData("text");
    if (!text) return;
    const matrix = parseClipboardMatrix(text);
    const isGrid = matrix.length > 1 || (matrix[0]?.length || 0) > 1;
    if (!isGrid && !text.includes("\t") && !text.includes("\n")) return;
    event.preventDefault();

    const active = activeCellRef.current;
    if (active) {
      pasteMatrixAt(matrix, active.row, active.col);
      toast.success("Pegado en celda activa");
      return;
    }
    const parsed = parseCustomersClipboard(text, columns);
    if (parsed.length === 0) return;
    mergeImported(parsed);
    toast.success(`${parsed.length} fila(s) pegada(s)`);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>, rowIndex: number, colIndex: number) {
    const key = event.key;
    if (key === "Tab") {
      event.preventDefault();
      const nextCol = event.shiftKey ? colIndex - 1 : colIndex + 1;
      if (nextCol >= 0 && nextCol < visibleColumns.length) {
        focusCell(rowIndex, nextCol);
        return;
      }
      if (!event.shiftKey) {
        if (rowIndex + 1 >= filteredRows.length) addRows(1);
        focusCell(rowIndex + 1, 0);
      } else if (rowIndex > 0) {
        focusCell(rowIndex - 1, visibleColumns.length - 1);
      }
      return;
    }
    if (key === "Enter" || key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      const nextRow = key === "ArrowUp" ? rowIndex - 1 : rowIndex + 1;
      if (nextRow < 0) return;
      if (nextRow >= filteredRows.length) {
        addRows(1);
        focusCell(filteredRows.length, colIndex);
        return;
      }
      focusCell(nextRow, colIndex);
    }
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-4" onPaste={onPaste}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <Link
            href="/admin/logistica"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--admin-muted)] hover:text-[var(--admin-ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Centro logístico
          </Link>
          <div className="flex items-center gap-2">
            <UserRound className="h-5 w-5 text-[var(--admin-accent)]" />
            <h1 className="text-2xl font-semibold text-[var(--admin-ink)]">Clientes</h1>
          </div>
          <p className="max-w-2xl text-sm text-[var(--admin-muted)]">
            Edita, pega o importa y se guarda solo en la base de datos. Incluye columnas
            personalizadas, validación RUC/DNI e import/export.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm">
            <RefreshCw className="h-4 w-4" /> Actualizar
          </button>
          <button type="button" onClick={() => void downloadCustomersTemplate(visibleColumns)} className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm">
            <FileDown className="h-4 w-4" /> Plantilla
          </button>
          <button type="button" onClick={() => void onExport("xlsx")} disabled={exporting} className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Excel
          </button>
          <button type="button" onClick={() => void onExport("csv")} disabled={exporting} className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm">
            CSV
          </button>
          {canManage && !schemaMissing && (
            <>
              <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm">
                <Upload className="h-4 w-4" /> Importar
              </button>
              <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv,.txt" className="hidden" onChange={(e) => void onImportFile(e)} />
              <button
                id="clientes-save-btn"
                type="button"
                onClick={() => void saveDirty({ silent: false, source: "manual" })}
                disabled={saving || dirtyCount === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-sm font-semibold text-black disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {saving ? "Guardando…" : dirtyCount > 0 ? `Guardar ahora (${dirtyCount})` : "Al día"}
              </button>
            </>
          )}
        </div>
      </div>

      {schemaMissing && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-100">
          <p className="font-semibold text-amber-50">Falta la migración SQL de clientes</p>
          <p className="mt-2">
            Ejecuta en Supabase: <code className="rounded bg-black/30 px-1.5 py-0.5">{schemaHint}</code>
          </p>
        </div>
      )}

      {showStats && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          {[
            ["Con datos", analysis.totalFilled],
            ["Con RUC", analysis.withRuc],
            ["Con DNI", analysis.withDni],
            ["Sin documento", analysis.missingDoc],
            ["Duplicados", analysis.duplicateCount],
            ["Errores", analysis.errorCount],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-xl border border-[var(--admin-line)] bg-[var(--admin-panel)] px-3 py-2">
              <div className="text-[11px] uppercase tracking-wide text-[var(--admin-muted)]">{label}</div>
              <div className="text-xl font-semibold text-[var(--admin-ink)]">{value}</div>
            </div>
          ))}
        </div>
      )}

      {(analysis.errorCount > 0 || analysis.warnCount > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-50">
          <AlertTriangle className="h-4 w-4" />
          {analysis.errorCount} error(es), {analysis.warnCount} aviso(s) de validación.
          <button type="button" className="underline" onClick={() => setOnlyIssues((v) => !v)}>
            {onlyIssues ? "Ver todas las filas" : "Ver solo problemas"}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-3">
        <div className="relative min-w-[200px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--admin-faint)]" />
          <input
            className="w-full rounded-lg border border-[var(--admin-line)] bg-[var(--admin-input)] py-2 pl-9 pr-3 text-sm"
            placeholder="Buscar…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {canManage && !schemaMissing && (
          <>
            <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--admin-line)] px-2 py-1">
              <input
                type="number"
                min={1}
                max={200}
                value={addCount}
                onChange={(e) => setAddCount(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
                className="w-14 bg-transparent px-1 py-1 text-sm outline-none"
              />
              <button type="button" onClick={() => addRows(addCount)} className="inline-flex items-center gap-1 px-2 py-1 text-sm">
                <Plus className="h-4 w-4" /> Filas
              </button>
            </div>
            <button type="button" onClick={insertBelowSelected} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm">
              <Rows3 className="h-4 w-4" /> Insertar
            </button>
            <button type="button" onClick={duplicateSelected} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm">
              <Copy className="h-4 w-4" /> Duplicar
            </button>
            <button type="button" onClick={() => void removeSelected()} disabled={selected.size === 0} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm disabled:opacity-50">
              <Trash2 className="h-4 w-4" /> Quitar ({selected.size})
            </button>
            <button id="clientes-undo-btn" type="button" onClick={undo} disabled={history.length === 0} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm disabled:opacity-50">
              <Undo2 className="h-4 w-4" /> Deshacer
            </button>
          </>
        )}

        <button type="button" onClick={() => setShowColsPanel((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm">
          <Columns3 className="h-4 w-4" /> Columnas
        </button>
        <button type="button" onClick={() => setShowStats((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm">
          <FileSpreadsheet className="h-4 w-4" /> Resumen
        </button>

        <label className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-xs text-[var(--admin-muted)]">
          <input
            type="checkbox"
            checked={autoSaveEnabled}
            onChange={(e) => setAutoSaveEnabled(e.target.checked)}
          />
          Autoguardado
        </label>

        <label className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-xs text-[var(--admin-muted)]">
          Importar
          <select value={importMode} onChange={(e) => setImportMode(e.target.value as ImportMode)} className="bg-transparent text-sm text-[var(--admin-ink)] outline-none">
            <option value="append">Agregar</option>
            <option value="replace">Reemplazar nuevas</option>
          </select>
        </label>

        <div className="rounded-lg border border-[var(--admin-line)] px-3 py-2 text-xs text-[var(--admin-muted)]">
          {saving
            ? "Guardando en la base de datos…"
            : dirtyCount > 0
              ? autoSaveEnabled
                ? `Pendiente: ${dirtyCount} · autoguarda en ~1.5s`
                : `Pendiente: ${dirtyCount}`
              : lastSavedAt
                ? `Guardado ${new Date(lastSavedAt).toLocaleTimeString()}`
                : "Sin cambios pendientes"}
          {autoSaveError ? ` · Error: ${autoSaveError}` : ""}
        </div>

        {selected.size > 0 && (
          <button type="button" onClick={() => void onExport("xlsx", true)} className="rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm">
            Exportar selección
          </button>
        )}
      </div>

      {showColsPanel && (
        <div className="space-y-3 rounded-xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-4">
          <div className="text-sm font-semibold text-[var(--admin-ink)]">Gestionar columnas</div>
          <div className="flex flex-wrap gap-2">
            {columns.map((col) => (
              <label key={col.id} className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-2 py-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={visibleIds.includes(col.id)}
                  onChange={() => toggleColumnVisible(col.id)}
                  disabled={col.key === "name"}
                />
                {col.label}
                {!col.builtin && (
                  <button type="button" className="text-red-500" onClick={() => removeCustomColumn(col.id)}>
                    ×
                  </button>
                )}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              value={newColLabel}
              onChange={(e) => setNewColLabel(e.target.value)}
              placeholder="Nueva columna (ej. ZONA, CONDICIÓN, CRÉDITO)"
              className="min-w-[260px] flex-1 rounded-lg border border-[var(--admin-line)] bg-[var(--admin-input)] px-3 py-2 text-sm"
              onKeyDown={(e) => {
                if (e.key === "Enter") addCustomColumn();
              }}
            />
            <button type="button" onClick={addCustomColumn} className="inline-flex items-center gap-2 rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-sm font-semibold text-black">
              <Plus className="h-4 w-4" /> Agregar columna
            </button>
          </div>
          <p className="text-xs text-[var(--admin-muted)]">
            Las columnas personalizadas se guardan en <code>sheet_extra</code> y quedan disponibles
            para el contador (zona, condición de pago, etc.).
          </p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando hoja…
        </div>
      ) : (
        <div className="overflow-auto rounded-xl border border-[#8fa0b3] shadow-sm">
          <table className="w-full min-w-[1100px] border-collapse text-sm">
            <thead>
              <tr>
                <th colSpan={visibleColumns.length + 3} className="bg-[#2f5496] px-3 py-3 text-center text-sm font-bold tracking-wide text-white">
                  CLIENTES
                </th>
              </tr>
              <tr>
                <th className="sticky top-0 z-10 w-10 border border-[#8fa0b3] bg-[#44546a] px-1 py-2 text-center">
                  <input
                    type="checkbox"
                    checked={filteredRows.length > 0 && filteredRows.every((r) => selected.has(r.localId))}
                    onChange={() => {
                      const ids = filteredRows.map((r) => r.localId);
                      setSelected((prev) => {
                        const all = ids.length > 0 && ids.every((id) => prev.has(id));
                        return all ? new Set() : new Set(ids);
                      });
                    }}
                  />
                </th>
                <th className="sticky top-0 z-10 w-12 border border-[#8fa0b3] bg-[#44546a] px-2 py-2 text-center text-[11px] font-bold text-white">#</th>
                {visibleColumns.map((field) => (
                  <th key={field.id} className={`sticky top-0 z-10 border border-[#8fa0b3] bg-[#44546a] px-2 py-2 text-center text-[11px] font-bold text-white ${field.width}`}>
                    <button type="button" onClick={() => toggleSort(field.key)} className="inline-flex items-center gap-1">
                      {field.label}
                      {sortKey === field.key ? (sortDir === "asc" ? <ArrowUpAZ className="h-3.5 w-3.5" /> : <ArrowDownAZ className="h-3.5 w-3.5" />) : null}
                    </button>
                  </th>
                ))}
                <th className="sticky top-0 z-10 w-14 border border-[#8fa0b3] bg-[#44546a] px-2 py-2 text-center text-[11px] font-bold text-white">—</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row, rowIndex) => {
                const banded = rowIndex % 2 === 1;
                const doc = validatePeruDocument(row.document_id);
                const isDup = analysis.duplicateLocalIds.has(row.localId);
                return (
                  <tr
                    key={row.localId}
                    className={
                      !doc.ok
                        ? "outline outline-1 outline-red-400/50"
                        : isDup
                          ? "outline outline-1 outline-orange-400/40"
                          : row.dirty
                            ? "outline outline-1 outline-amber-400/50"
                            : undefined
                    }
                  >
                    <td className={`border border-[#8fa0b3] px-1 text-center ${banded ? "bg-[#d6dce4]" : "bg-white"}`}>
                      <input
                        type="checkbox"
                        checked={selected.has(row.localId)}
                        onChange={() =>
                          setSelected((prev) => {
                            const next = new Set(prev);
                            if (next.has(row.localId)) next.delete(row.localId);
                            else next.add(row.localId);
                            return next;
                          })
                        }
                      />
                    </td>
                    <td className={`border border-[#8fa0b3] px-2 text-center text-xs tabular-nums text-[#4b5563] ${banded ? "bg-[#d6dce4]" : "bg-white"}`}>
                      {rowIndex + 1}
                      {row.dirty ? "*" : ""}
                    </td>
                    {visibleColumns.map((field, colIndex) => (
                      <td key={field.id} className={`border border-[#8fa0b3] p-0 ${banded ? "bg-[#d6dce4]" : "bg-white"}`}>
                        <input
                          data-cell={`${rowIndex}-${colIndex}`}
                          value={getCellValue(row, field)}
                          disabled={!canManage || schemaMissing}
                          onFocus={() => {
                            activeCellRef.current = { row: rowIndex, col: colIndex };
                          }}
                          onChange={(e) => updateCell(row.localId, field, e.target.value)}
                          onKeyDown={(e) => onKeyDown(e, rowIndex, colIndex)}
                          className={`h-9 w-full bg-transparent px-2 text-[13px] text-[#1f2937] outline-none focus:bg-[#fff8e7] ${
                            field.key === "phone" || field.key === "document_id" ? "text-center" : "text-left"
                          }`}
                          placeholder="…"
                          title={
                            field.key === "document_id" && !doc.ok
                              ? doc.message
                              : isDup
                                ? "Posible duplicado"
                                : undefined
                          }
                        />
                      </td>
                    ))}
                    <td className={`border border-[#8fa0b3] px-1 text-center ${banded ? "bg-[#d6dce4]" : "bg-white"}`}>
                      {canManage && !schemaMissing && (
                        <button
                          type="button"
                          onClick={() => void removeRow(row)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded text-[#9ca3af] hover:bg-red-50 hover:text-red-600"
                          title={row.id ? "Archivar" : "Quitar"}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--admin-muted)]">
        <span>Rojo = RUC/DNI inválido · Naranja = posible duplicado · * = pendiente de autoguardado</span>
        <span>Autoguardado activo · Ctrl+S fuerza guardado · Ctrl+V pega</span>
        {analysis.topCities.length > 0 && (
          <span>
            Ciudades: {analysis.topCities.map((c) => `${c.city} (${c.count})`).join(", ")}
          </span>
        )}
      </div>
    </div>
  );
}
