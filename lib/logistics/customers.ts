  import type { SupabaseClient } from "@supabase/supabase-js";
  import type { StaffRole } from "@/lib/admin-permissions";
  import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";

  export { isLogisticsSchemaMissing };

  /** JSON recursivo para sheet_extra / payloads RPC. */
  export type CrmJson =
    | string
    | number
    | boolean
    | null
    | CrmJson[]
    | { [key: string]: CrmJson };

  export type CrmSheetExtra = { [key: string]: CrmJson };

  /** Aplana sheet_extra a mapa string para la hoja / UI. */
  export function sheetExtraToStringMap(
    extra: CrmSheetExtra | Record<string, string> | null | undefined
  ): Record<string, string> {
    if (!extra || typeof extra !== "object" || Array.isArray(extra)) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(extra)) {
      if (value == null) continue;
      if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed) out[key] = trimmed;
      } else if (typeof value === "number" || typeof value === "boolean") {
        out[key] = String(value);
      }
    }
    return out;
  }

  export type CrmCustomer = {
    id: string;
    name: string;
    contact_name?: string | null;
    phone?: string | null;
    email?: string | null;
    city?: string | null;
    zone?: string | null;
    notes?: string | null;
    document_id?: string | null;
    address?: string | null;
    photo_url?: string | null;
    sheet_extra?: CrmSheetExtra | null;
    workbook_id?: string | null;
    is_active?: boolean | null;
    default_seller_id?: string | null;
    created_at?: string;
    updated_at?: string;
  };

  export type CustomerSheetFields = {
    name: string;
    contact_name?: string | null;
    phone?: string | null;
    address?: string | null;
    zone?: string | null;
    document_id?: string | null;
    email?: string | null;
    city?: string | null;
    notes?: string | null;
    /** La hoja trabaja con strings planos; el servidor acepta CrmJson. */
    sheet_extra?: Record<string, string> | null;
  };

  export type CustomerLocation = {
    id: string;
    customer_id: string;
    label: string;
    address?: string | null;
    city?: string | null;
    reference_note?: string | null;
    lat?: number | null;
    lng?: number | null;
    is_primary: boolean;
  };

  export type SellerOption = {
    id: string;
    name: string;
    email: string;
    role: string;
  };

  export type VisitOutcome =
    | "programada"
    | "realizada"
    | "no_encontrado"
    | "interes"
    | "pedido"
    | "cancelada";

  export const VISIT_OUTCOME_LABELS: Record<VisitOutcome, string> = {
    programada: "Programada",
    realizada: "Realizada",
    no_encontrado: "No encontrado",
    interes: "Con interés",
    pedido: "Generó pedido",
    cancelada: "Cancelada",
  };

  export type VisitValidationStatus = "pendiente" | "aprobada" | "rechazada";

  export type SalesVisit = {
    id: string;
    customer_id: string;
    seller_user_id: string;
    location_id?: string | null;
    visited_at: string;
    checkin_lat?: number | null;
    checkin_lng?: number | null;
    checkout_at?: string | null;
    checkout_lat?: number | null;
    checkout_lng?: number | null;
    outcome: VisitOutcome;
    notes?: string | null;
    validation_status?: VisitValidationStatus | null;
    validated_by?: string | null;
    validated_at?: string | null;
    validation_notes?: string | null;
    field_route_stop_id?: string | null;
    evidence_count?: number | null;
    created_at?: string;
    customer?: Pick<CrmCustomer, "id" | "name" | "city" | "phone"> | null;
    seller?: Pick<SellerOption, "id" | "name" | "email"> | null;
  };

  export function mapsUrl(lat: number, lng: number) {
    return `https://www.google.com/maps?q=${lat},${lng}`;
  }

  /** Capacidades CRM por rol (UI + capa lib). La seguridad real es RLS/triggers. */
  export type CrmSheetCapabilities = {
    canView: boolean;
    canEditCommercial: boolean;
    canCreate: boolean;
    canArchive: boolean;
    canAssignSeller: boolean;
    canManageWorkbooks: boolean;
    canImportReplace: boolean;
    isManager: boolean;
    isVendor: boolean;
  };

  export function crmSheetCapabilities(
    role: StaffRole | null | undefined
  ): CrmSheetCapabilities {
    const isManager = role === "admin" || role === "supervisor";
    const isVendor = role === "vendor";
    return {
      canView: isManager || isVendor,
      canEditCommercial: isManager || isVendor,
      canCreate: isManager || isVendor,
      canArchive: isManager,
      canAssignSeller: isManager,
      canManageWorkbooks: isManager,
      canImportReplace: isManager,
      isManager,
      isVendor,
    };
  }

  /**
   * Listado de vendedores para selects.
   * No asume que supervisor pueda leer `users` bajo RLS actual: ante denegación, [].
   */
  export async function fetchSellers(supabase: SupabaseClient) {
    const { data, error } = await supabase
      .from("users")
      .select("id,name,email,role")
      .eq("is_active", true)
      .in("role", ["vendor", "supervisor", "admin"])
      .order("name");
    if (error) {
      if (
        isLogisticsSchemaMissing(error) ||
        /permission|rls|policy|42501|not allowed|forbidden/i.test(error.message || "")
      ) {
        return [] as SellerOption[];
      }
      throw error;
    }
    return (data || []) as SellerOption[];
  }

  const CUSTOMER_SELECT =
    "id,name,contact_name,phone,email,city,zone,notes,document_id,address,photo_url,sheet_extra,workbook_id,is_active,default_seller_id,created_at,updated_at";

  function errMessage(error: unknown): string {
    if (!error) return "Error desconocido";
    if (typeof error === "string") return error;
    const e = error as { message?: string; code?: string };
    return e.message || e.code || "Error desconocido";
  }

  export async function fetchCrmCustomers(
    supabase: SupabaseClient,
    options?: {
      role?: StaffRole | null;
      userId?: string | null;
      query?: string;
      limit?: number;
      activeOnly?: boolean;
      workbookId?: string | null;
    }
  ) {
    const selectLegacy = CUSTOMER_SELECT.replace(",photo_url", "");
    let queryBuilder = supabase
      .from("customers")
      .select(CUSTOMER_SELECT)
      .order("name", { ascending: true })
      .limit(options?.limit || 2000);

    if (options?.workbookId) {
      queryBuilder = queryBuilder.eq("workbook_id", options.workbookId);
    }

    let { data, error } = await queryBuilder;
    if (error && /photo_url|schema cache|does not exist/i.test(error.message || "")) {
      let retry = supabase
        .from("customers")
        .select(selectLegacy)
        .order("name", { ascending: true })
        .limit(options?.limit || 2000);
      if (options?.workbookId) {
        retry = retry.eq("workbook_id", options.workbookId);
      }
      const second = await retry;
      data = second.data as typeof data;
      error = second.error;
    }
    if (error) throw error;
    let rows = (data || []) as CrmCustomer[];

    if (options?.activeOnly !== false) {
      rows = rows.filter((c) => c.is_active !== false);
    }

    if (options?.role === "vendor" && options.userId) {
      const { data: assigns, error: assignError } = await supabase
        .from("customer_assignments")
        .select("customer_id")
        .eq("seller_user_id", options.userId);
      if (assignError && !isLogisticsSchemaMissing(assignError)) throw assignError;
      const assigned = new Set((assigns || []).map((a) => String(a.customer_id)));
      rows = rows.filter(
        (c) => c.default_seller_id === options.userId || assigned.has(c.id)
      );
    }

    const query = options?.query?.trim().toLowerCase();
    if (query) {
      rows = rows.filter((c) => {
        const blob = [
          c.name,
          c.contact_name,
          c.phone,
          c.email,
          c.city,
          c.zone,
          c.document_id,
          c.address,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return blob.includes(query);
      });
    }

    return rows;
  }

  export async function upsertCrmCustomer(
    supabase: SupabaseClient,
    input: {
      id?: string;
      name: string;
      contact_name?: string | null;
      phone?: string | null;
      email?: string | null;
      city?: string | null;
      zone?: string | null;
      notes?: string | null;
      document_id?: string | null;
      address?: string | null;
      sheet_extra?: CrmSheetExtra | Record<string, string> | null;
      is_active?: boolean;
      default_seller_id?: string | null;
      workbook_id?: string | null;
      setWorkbook?: boolean;
    },
    options?: {
      role?: StaffRole | null;
      userId?: string | null;
    }
  ) {
    const name = input.name.trim();
    if (!name) throw new Error("El nombre del establecimiento es obligatorio");
    const caps = crmSheetCapabilities(options?.role);

    if (!caps.canEditCommercial) {
      throw new Error("No tienes permiso para guardar establecimientos");
    }

    const sheetExtra =
      input.sheet_extra && Object.keys(input.sheet_extra).length > 0
        ? (input.sheet_extra as CrmSheetExtra)
        : null;

    // Solo columnas con GRANT UPDATE comercial (008). Sin updated_at/admin.
    const commercial: Record<string, unknown> = {
      name,
      contact_name: input.contact_name?.trim() || null,
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      city: input.city?.trim() || null,
      zone: input.zone?.trim() || null,
      notes: input.notes?.trim() || null,
      document_id: input.document_id?.trim() || null,
      address: input.address?.trim() || null,
    };
    if (sheetExtra) {
      commercial.sheet_extra = sheetExtra;
    }

    if (input.id) {
      const { data, error } = await supabase
        .from("customers")
        .update(commercial)
        .eq("id", input.id)
        .select(CUSTOMER_SELECT)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new Error(
          "No se pudo actualizar el establecimiento (sin acceso RLS o no existe)"
        );
      }

      if (
        caps.isManager &&
        (input.is_active !== undefined ||
          input.default_seller_id !== undefined ||
          input.setWorkbook)
      ) {
        return patchCustomerAdminFields(supabase, {
          id: input.id,
          is_active: input.is_active,
          default_seller_id: input.default_seller_id,
          setDefaultSeller: input.default_seller_id !== undefined,
          workbook_id: input.workbook_id ?? null,
          setWorkbook: Boolean(input.setWorkbook),
        });
      }

      return data as CrmCustomer;
    }

    if (caps.isVendor) {
      // Alta vendor: RPC fuerza seller; cliente no envía workbook/vendedor
      const { data, error } = await supabase.rpc("crm_create_my_establishment", {
        p_name: commercial.name,
        p_contact_name: commercial.contact_name,
        p_phone: commercial.phone,
        p_email: commercial.email,
        p_city: commercial.city,
        p_zone: commercial.zone,
        p_notes: commercial.notes,
        p_document_id: commercial.document_id,
        p_address: commercial.address,
        p_sheet_extra: sheetExtra || {},
      });
      if (error) {
        // Fallback: INSERT solo columnas comerciales; trigger fuerza seller
        if (
          error.code === "PGRST202" ||
          /crm_create_my_establishment/i.test(error.message || "")
        ) {
          const insertPayload = { ...commercial };
          if (sheetExtra) insertPayload.sheet_extra = sheetExtra;
          const { data: inserted, error: insertError } = await supabase
            .from("customers")
            .insert(insertPayload)
            .select(CUSTOMER_SELECT)
            .maybeSingle();
          if (insertError) throw insertError;
          if (!inserted) {
            throw new Error("No se pudo crear el establecimiento (RLS)");
          }
          return inserted as CrmCustomer;
        }
        throw error;
      }
      if (!data) {
        throw new Error("No se pudo crear el establecimiento (RPC sin fila)");
      }
      return data as CrmCustomer;
    }

    // Manager: INSERT comercial + patch admin (workbook / seller / active)
    const { data, error } = await supabase
      .from("customers")
      .insert(commercial)
      .select(CUSTOMER_SELECT)
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      throw new Error("No se pudo crear el establecimiento (RLS)");
    }
    const created = data as CrmCustomer;
    if (
      caps.isManager &&
      (input.is_active !== undefined ||
        input.default_seller_id !== undefined ||
        input.setWorkbook)
    ) {
      try {
        return await patchCustomerAdminFields(supabase, {
          id: created.id,
          is_active: input.is_active !== false,
          default_seller_id: input.default_seller_id ?? null,
          setDefaultSeller: input.default_seller_id !== undefined,
          workbook_id: input.workbook_id ?? null,
          setWorkbook: Boolean(input.setWorkbook),
        });
      } catch (adminErr) {
        // Sin RPC atómica comercial+admin: no devolver el alta como éxito completo
        throw new Error(
          `Alta comercial creada (${created.id}) pero el parche admin falló: ${errMessage(adminErr)}. Requiere revisión manual o RPC atómica.`
        );
      }
    }
    return created;
  }

  /** Parche admin (is_active / seller / workbook) vía RPC SECURITY DEFINER (008). */
  export async function patchCustomerAdminFields(
    supabase: SupabaseClient,
    input: {
      id: string;
      is_active?: boolean | null;
      default_seller_id?: string | null;
      setDefaultSeller?: boolean;
      workbook_id?: string | null;
      setWorkbook?: boolean;
    }
  ) {
    const { data, error } = await supabase.rpc("crm_manager_patch_customer_admin", {
      p_id: input.id,
      p_is_active: input.is_active ?? null,
      p_default_seller_id: input.default_seller_id ?? null,
      p_set_default_seller: Boolean(input.setDefaultSeller),
      p_workbook_id: input.workbook_id ?? null,
      p_set_workbook: Boolean(input.setWorkbook),
    });
    if (error) throw error;
    if (!data) {
      throw new Error("No se pudo aplicar el parche administrativo");
    }
    return data as CrmCustomer;
  }

  export type SheetUpsertResult = {
    localId?: string;
    customer: CrmCustomer;
    op: "insert" | "update";
  };

  export type SheetUpsertSkipped = {
    localId?: string;
    name: string;
    reason: string;
    matchedId?: string;
    matchedName?: string;
  };

  export type SheetUpsertFailed = {
    localId?: string;
    name: string;
    reason: string;
    op?: "insert" | "update";
    matchedId?: string;
  };

  export type SheetUpsertBatchResult = {
    saved: SheetUpsertResult[];
    skipped: SheetUpsertSkipped[];
    failed: SheetUpsertFailed[];
  };

  export async function upsertCrmCustomerSheetRows(
    supabase: SupabaseClient,
    rows: Array<CustomerSheetFields & { id?: string; localId?: string }>,
    options?: {
      /**
       * Workbook a aplicar. Sin `setWorkbook`, solo setea si hay string.
       * Con `setWorkbook: true` y `workbookId: null` limpia el vínculo.
       */
      workbookId?: string | null;
      /** Aplica workbookId de forma explícita (incluido null = limpiar). */
      setWorkbook?: boolean;
      /** Evita altas duplicadas contra BD y dentro del lote (por defecto true). */
      skipDuplicates?: boolean;
      role?: StaffRole | null;
      userId?: string | null;
    }
  ): Promise<SheetUpsertBatchResult> {
    const { splitUniqueAndDuplicates } = await import("@/lib/logistics/customers-sheet");
    const skipDuplicates = options?.skipDuplicates !== false;
    const caps = crmSheetCapabilities(options?.role);
    // Distinguir conservar vs limpiar: setWorkbook explícito o string presente
    const workbookPatch =
      options?.setWorkbook === true
        ? { apply: true as const, id: options.workbookId ?? null }
        : typeof options?.workbookId === "string" && options.workbookId
          ? { apply: true as const, id: options.workbookId }
          : { apply: false as const, id: null as string | null };
    const workbookId = workbookPatch.apply ? workbookPatch.id : null;

    if (!caps.canEditCommercial) {
      throw new Error("No tienes permiso para guardar establecimientos");
    }

    const cleaned = rows
      .map((row) => {
        const cleanedExtra = sheetExtraToStringMap(row.sheet_extra || {});
        return {
          localId: row.localId,
          id: row.id,
          name: (row.name || "").trim(),
          contact_name: (row.contact_name || "").trim() || null,
          phone: (row.phone || "").trim() || null,
          address: (row.address || "").trim() || null,
          document_id: (row.document_id || "").trim() || null,
          email: (row.email || "").trim() || null,
          city: (row.city || "").trim() || null,
          zone: (row.zone || "").trim() || null,
          notes: (row.notes || "").trim() || null,
          sheet_extra: cleanedExtra,
        };
      })
      .filter((row) => row.name);

    if (cleaned.length === 0) {
      throw new Error("No hay filas válidas para guardar (falta nombre de establecimiento)");
    }

    const results: SheetUpsertResult[] = [];
    const skipped: SheetUpsertSkipped[] = [];
    const failed: SheetUpsertFailed[] = [];
    const chunkSize = 40;

    // Actualizaciones: UPDATE explícito por id (nunca UPSERT: id sin GRANT INSERT/UPDATE)
    const toUpdate = cleaned.filter((r) => r.id);
    for (const row of toUpdate) {
      if (!row.id) continue;
      // No incluir sheet_extra vacío: evita borrar extras si el import no trae columnas custom
      const commercialFields: Record<string, unknown> = {
        name: row.name,
        contact_name: row.contact_name,
        phone: row.phone,
        address: row.address,
        document_id: row.document_id,
        email: row.email,
        city: row.city,
        zone: row.zone,
        notes: row.notes,
      };
      if (Object.keys(row.sheet_extra).length > 0) {
        commercialFields.sheet_extra = row.sheet_extra;
      }
      try {
        const { data, error } = await supabase
          .from("customers")
          .update(commercialFields)
          .eq("id", row.id)
          .select(CUSTOMER_SELECT)
          .maybeSingle();
        if (error) throw error;
        // RLS sin match → data null: informar, no éxito
        if (!data) {
          failed.push({
            localId: row.localId,
            name: row.name,
            reason: "Filtrado por RLS o no existe (UPDATE sin filas)",
            op: "update",
            matchedId: row.id,
          });
          continue;
        }

        let customer = data as CrmCustomer;
        if (caps.isManager && workbookPatch.apply) {
          try {
            customer = await patchCustomerAdminFields(supabase, {
              id: row.id,
              is_active: true,
              workbook_id: workbookPatch.id,
              setWorkbook: true,
            });
          } catch (wbErr) {
            // No reportar éxito parcial admin: comercial ya pudo escribirse (sin RPC atómica)
            failed.push({
              localId: row.localId,
              name: row.name,
              reason: `Parcial: comercial OK, workbook/admin falló: ${errMessage(wbErr)}`,
              op: "update",
              matchedId: row.id,
            });
            continue;
          }
        }
        results.push({ localId: row.localId, customer, op: "update" });
      } catch (e) {
        failed.push({
          localId: row.localId,
          name: row.name,
          reason: errMessage(e),
          op: "update",
          matchedId: row.id,
        });
      }
    }

    // Altas con control de duplicados
    let toInsert = cleaned.filter((r) => !r.id);
    if (!caps.canCreate && toInsert.length > 0) {
      throw new Error("No tienes permiso para crear establecimientos");
    }

    if (skipDuplicates && toInsert.length > 0) {
      let existingQuery = supabase
        .from("customers")
        .select(CUSTOMER_SELECT)
        .neq("is_active", false)
        .limit(8000);
      if (caps.isManager && workbookId) {
        existingQuery = existingQuery.eq("workbook_id", workbookId);
      }
      const { data: existingData, error: existingError } = await existingQuery;
      if (existingError) throw existingError;

      const existing = ((existingData || []) as CrmCustomer[]).map((c) => ({
        id: c.id,
        name: c.name,
        contact_name: c.contact_name,
        phone: c.phone,
        address: c.address,
        zone: c.zone,
        document_id: c.document_id,
        email: c.email,
        city: c.city,
        notes: c.notes,
        sheet_extra: sheetExtraToStringMap(c.sheet_extra),
      }));

      const { unique, duplicates } = splitUniqueAndDuplicates(toInsert, existing);
      duplicates.forEach((dup) => {
        skipped.push({
          localId: dup.row.localId,
          name: dup.row.name || "Sin nombre",
          reason: dup.message,
          matchedId: dup.matchedId,
          matchedName: dup.matchedName,
        });
      });
      toInsert = unique;
    }

    for (let i = 0; i < toInsert.length; i += chunkSize) {
      const chunk = toInsert.slice(i, i + chunkSize);
      if (caps.isVendor) {
        for (const row of chunk) {
          try {
            const created = await upsertCrmCustomer(
              supabase,
              {
                name: row.name,
                contact_name: row.contact_name,
                phone: row.phone,
                email: row.email,
                city: row.city,
                zone: row.zone,
                notes: row.notes,
                document_id: row.document_id,
                address: row.address,
                sheet_extra: row.sheet_extra,
              },
              { role: options?.role, userId: options?.userId }
            );
            // sheet_extra ya va en RPC/insert; si quedó vacío y hay extra, segundo UPDATE
            if (
              row.sheet_extra &&
              Object.keys(row.sheet_extra).length > 0 &&
              (!created.sheet_extra || Object.keys(created.sheet_extra).length === 0)
            ) {
              const { data: withExtra, error: extraError } = await supabase
                .from("customers")
                .update({ sheet_extra: row.sheet_extra })
                .eq("id", created.id)
                .select(CUSTOMER_SELECT)
                .maybeSingle();
              if (extraError) {
                // No reportar en saved: el resultado real es fallo de sheet_extra
                // (la fila comercial puede existir en BD; no es éxito de import completo)
                failed.push({
                  localId: row.localId,
                  name: row.name,
                  reason: `sheet_extra falló tras alta comercial (${created.id}): ${errMessage(extraError)}`,
                  op: "insert",
                  matchedId: created.id,
                });
                continue;
              }
              if (!withExtra) {
                failed.push({
                  localId: row.localId,
                  name: row.name,
                  reason: `sheet_extra filtrado por RLS tras alta comercial (${created.id})`,
                  op: "insert",
                  matchedId: created.id,
                });
                continue;
              }
              results.push({
                localId: row.localId,
                customer: withExtra as CrmCustomer,
                op: "insert",
              });
            } else {
              results.push({ localId: row.localId, customer: created, op: "insert" });
            }
          } catch (e) {
            failed.push({
              localId: row.localId,
              name: row.name,
              reason: errMessage(e),
              op: "insert",
            });
          }
        }
        continue;
      }

      // INSERT solo columnas comerciales (GRANT 008); workbook/active vía RPC
      // Una fila fallida no debe ocultar el resto → insert por fila
      for (const row of chunk) {
        try {
          const payload: Record<string, unknown> = {
            name: row.name,
            contact_name: row.contact_name,
            phone: row.phone,
            address: row.address,
            document_id: row.document_id,
            email: row.email,
            city: row.city,
            zone: row.zone,
            notes: row.notes,
          };
          if (Object.keys(row.sheet_extra).length > 0) {
            payload.sheet_extra = row.sheet_extra;
          }
          const { data, error } = await supabase
            .from("customers")
            .insert(payload)
            .select(CUSTOMER_SELECT)
            .maybeSingle();
          if (error) throw error;
          if (!data) {
            failed.push({
              localId: row.localId,
              name: row.name,
              reason: "INSERT filtrado por RLS (sin fila)",
              op: "insert",
            });
            continue;
          }
          let customer = data as CrmCustomer;
          if (caps.isManager && workbookPatch.apply) {
            try {
              customer = await patchCustomerAdminFields(supabase, {
                id: customer.id,
                is_active: true,
                workbook_id: workbookPatch.id,
                setWorkbook: true,
              });
            } catch (wbErr) {
              failed.push({
                localId: row.localId,
                name: row.name,
                reason: `Parcial: alta comercial OK, workbook/admin falló: ${errMessage(wbErr)}`,
                op: "insert",
                matchedId: customer.id,
              });
              continue;
            }
          }
          results.push({ localId: row.localId, customer, op: "insert" });
        } catch (e) {
          failed.push({
            localId: row.localId,
            name: row.name,
            reason: errMessage(e),
            op: "insert",
          });
        }
      }
    }

    return { saved: results, skipped, failed };
  }

  export async function softDeleteCrmCustomer(
    supabase: SupabaseClient,
    id: string,
    options?: { role?: StaffRole | null }
  ) {
    const caps = crmSheetCapabilities(options?.role);
    if (!caps.canArchive) {
      throw new Error("Solo administradores o supervisores pueden archivar establecimientos");
    }
    await patchCustomerAdminFields(supabase, {
      id,
      is_active: false,
    });
  }

  export async function assignCustomerSeller(
    supabase: SupabaseClient,
    input: {
      customerId: string;
      sellerUserId: string;
      assignedBy?: string | null;
      setDefault?: boolean;
    },
    options?: { role?: StaffRole | null }
  ) {
    const caps = crmSheetCapabilities(options?.role);
    if (!caps.canAssignSeller) {
      throw new Error("Solo administradores o supervisores pueden reasignar cartera");
    }

    // Principal: exclusivamente vía RPC administrativa
    if (input.setDefault !== false) {
      await patchCustomerAdminFields(supabase, {
        id: input.customerId,
        default_seller_id: input.sellerUserId,
        setDefaultSeller: true,
      });
      return;
    }

    // Secundaria: insert atómico con ignoreDuplicates (evita carrera check-then-insert
    // y no degrada is_primary si la fila ya existe como primaria).
    // Nota: ignoreDuplicates no es un UPSERT que reescriba columnas.
    const { error } = await supabase.from("customer_assignments").upsert(
      {
        customer_id: input.customerId,
        seller_user_id: input.sellerUserId,
        is_primary: false,
        assigned_by: input.assignedBy || null,
      },
      { onConflict: "customer_id,seller_user_id", ignoreDuplicates: true }
    );
    if (error) throw error;
  }

  export async function fetchCustomerLocations(supabase: SupabaseClient, customerId: string) {
    const { data, error } = await supabase
      .from("customer_locations")
      .select("*")
      .eq("customer_id", customerId)
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data || []) as CustomerLocation[];
  }

  export async function deleteCustomerLocation(
    supabase: SupabaseClient,
    locationId: string
  ) {
    const { error } = await supabase
      .from("customer_locations")
      .delete()
      .eq("id", locationId);
    if (error) throw error;
  }

  /**
   * Alta/edición de ubicación.
   *
   * NO es atómica al marcar `is_primary`: desde el cliente se hace
   * (1) insert/update de la nueva principal y (2) degradar las demás.
   * Así un fallo en el paso 2 deja ≥1 primaria (posible duplicado), no cero.
   * Garantizar exactamente una primaria en un solo commit requiere una RPC
   * transaccional en SQL (p. ej. `crm_upsert_customer_location_primary`); no existe aún.
   */
  export async function upsertCustomerLocation(
    supabase: SupabaseClient,
    input: {
      id?: string;
      customer_id: string;
      label?: string;
      address?: string | null;
      city?: string | null;
      reference_note?: string | null;
      lat?: number | null;
      lng?: number | null;
      is_primary?: boolean;
    }
  ) {
    const wantPrimary = Boolean(input.is_primary);
    const payload = {
      customer_id: input.customer_id,
      label: input.label?.trim() || "Principal",
      address: input.address?.trim() || null,
      city: input.city?.trim() || null,
      reference_note: input.reference_note?.trim() || null,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      is_primary: wantPrimary,
      updated_at: new Date().toISOString(),
    };

    let saved: CustomerLocation;

    if (input.id) {
      const { data, error } = await supabase
        .from("customer_locations")
        .update(payload)
        .eq("id", input.id)
        .select("*")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new Error("No se pudo actualizar la ubicación (RLS o no existe)");
      }
      saved = data as CustomerLocation;
    } else {
      const { data, error } = await supabase
        .from("customer_locations")
        .insert(payload)
        .select("*")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        throw new Error("No se pudo crear la ubicación (RLS)");
      }
      saved = data as CustomerLocation;
    }

    // Degradar otras primarias DESPUÉS de tener la nueva (evita quedar en 0).
    // Si esto falla: pueden quedar 2 primarias; no se revierte el guardado anterior.
    if (wantPrimary) {
      const { error: demoteError } = await supabase
        .from("customer_locations")
        .update({ is_primary: false, updated_at: new Date().toISOString() })
        .eq("customer_id", input.customer_id)
        .eq("is_primary", true)
        .neq("id", saved.id);
      if (demoteError) {
        throw new Error(
          `Ubicación principal guardada (${saved.id}), pero no se pudo degradar otras primarias: ${demoteError.message}. Operación no atómica; requiere RPC transaccional.`
        );
      }
    }

    return saved;
  }

  export async function fetchSalesVisits(
    supabase: SupabaseClient,
    options?: { role?: StaffRole | null; userId?: string | null; limit?: number }
  ) {
    let q = supabase
      .from("sales_visits")
      .select(
        "id,customer_id,seller_user_id,location_id,visited_at,checkin_lat,checkin_lng,checkout_at,checkout_lat,checkout_lng,outcome,notes,validation_status,validated_by,validated_at,validation_notes,field_route_stop_id,evidence_count,created_at"
      )
      .order("visited_at", { ascending: false })
      .limit(options?.limit || 100);

    if (options?.role === "vendor" && options.userId) {
      q = q.eq("seller_user_id", options.userId);
    }

    let { data, error } = await q;
    if (error && /checkout_at|validation_status|evidence_count|field_route_stop/i.test(error.message || "")) {
      let fallbackQ = supabase
        .from("sales_visits")
        .select(
          "id,customer_id,seller_user_id,location_id,visited_at,checkin_lat,checkin_lng,outcome,notes,created_at"
        )
        .order("visited_at", { ascending: false })
        .limit(options?.limit || 100);
      if (options?.role === "vendor" && options.userId) {
        fallbackQ = fallbackQ.eq("seller_user_id", options.userId);
      }
      const fallback = await fallbackQ;
      data = fallback.data as typeof data;
      error = fallback.error;
    }
    if (error) throw error;
    const visits = (data || []) as SalesVisit[];
    if (visits.length === 0) return visits;

    const customerIds = [...new Set(visits.map((v) => v.customer_id))];
    const sellerIds = [...new Set(visits.map((v) => v.seller_user_id))];

    const [customersRes, sellersRes] = await Promise.all([
      supabase.from("customers").select("id,name,city,phone").in("id", customerIds),
      supabase.from("users").select("id,name,email").in("id", sellerIds),
    ]);
    if (customersRes.error) throw customersRes.error;
    // users puede denegar a supervisor: mapa vacío, no tumbar visitas
    let sellers = sellersRes.data || [];
    if (sellersRes.error) {
      if (
        /permission|rls|policy|42501|not allowed|forbidden/i.test(
          sellersRes.error.message || ""
        )
      ) {
        sellers = [];
      } else {
        throw sellersRes.error;
      }
    }

    const customerMap = new Map((customersRes.data || []).map((c) => [c.id, c]));
    const sellerMap = new Map(sellers.map((s) => [s.id, s]));

    return visits.map((v) => ({
      ...v,
      customer: customerMap.get(v.customer_id) || null,
      seller: sellerMap.get(v.seller_user_id) || null,
    }));
  }

  export async function createSalesVisit(
    supabase: SupabaseClient,
    input: {
      customer_id: string;
      seller_user_id: string;
      location_id?: string | null;
      visited_at?: string;
      checkin_lat?: number | null;
      checkin_lng?: number | null;
      outcome?: VisitOutcome;
      notes?: string | null;
    }
  ) {
    const { data, error } = await supabase
      .from("sales_visits")
      .insert({
        customer_id: input.customer_id,
        seller_user_id: input.seller_user_id,
        location_id: input.location_id || null,
        visited_at: input.visited_at || new Date().toISOString(),
        checkin_lat: input.checkin_lat ?? null,
        checkin_lng: input.checkin_lng ?? null,
        outcome: input.outcome || "realizada",
        notes: input.notes?.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      throw new Error("No se pudo registrar la visita (RLS)");
    }
    return data as SalesVisit;
  }

  export async function updateSalesVisit(
    supabase: SupabaseClient,
    id: string,
    input: {
      outcome?: VisitOutcome;
      notes?: string | null;
      checkin_lat?: number | null;
      checkin_lng?: number | null;
      visited_at?: string;
      location_id?: string | null;
    }
  ) {
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (input.outcome !== undefined) payload.outcome = input.outcome;
    if (input.notes !== undefined) payload.notes = input.notes?.trim() || null;
    if (input.checkin_lat !== undefined) payload.checkin_lat = input.checkin_lat;
    if (input.checkin_lng !== undefined) payload.checkin_lng = input.checkin_lng;
    if (input.visited_at !== undefined) payload.visited_at = input.visited_at;
    if (input.location_id !== undefined) {
      payload.location_id = input.location_id || null;
    }

    const { data, error } = await supabase
      .from("sales_visits")
      .update(payload)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      throw new Error("No se pudo actualizar la visita (RLS o no existe)");
    }
    return data as SalesVisit;
  }

  export function readBrowserPosition(): Promise<{ lat: number; lng: number }> {
    return new Promise((resolve, reject) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        reject(new Error("Geolocalización no disponible en este dispositivo"));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        () => reject(new Error("No se pudo obtener la ubicación. Revisa permisos del navegador.")),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    });
  }
