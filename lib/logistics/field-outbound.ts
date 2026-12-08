import type { SupabaseClient } from "@supabase/supabase-js";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";

export type FieldOutboundLine = {
  productName: string;
  brand: string | null;
  presentationLabel: string | null;
  qtyPicked: number;
};

export type FieldOutboundRow = {
  pickListId: string;
  pickListCode: string;
  completedAt: string;
  warehouseId: string;
  orderId: string;
  orderCode: string;
  customerId: string | null;
  clientName: string;
  lines: FieldOutboundLine[];
  totalUnits: number;
};

function daysAgoIso(days: number) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (days - 1));
  return d.toISOString();
}

function pushLine(
  map: Map<string, FieldOutboundLine[]>,
  key: string,
  line: FieldOutboundLine
) {
  const list = map.get(key) || [];
  list.push(line);
  map.set(key, list);
}

/**
 * Salidas de inventario por cliente.
 * Fuentes (en orden): pickings completados → pedidos listos con pick_list →
 * movimientos `picking_salida` enlazados a pedido.
 */
export async function fetchFieldOutboundByCustomer(
  supabase: SupabaseClient,
  options?: { days?: number; limit?: number; customerId?: string }
): Promise<FieldOutboundRow[]> {
  const days = options?.days ?? 30;
  const limit = options?.limit ?? 60;
  const since = daysAgoIso(days);
  const byKey = new Map<string, FieldOutboundRow>();

  const mergeRow = (row: FieldOutboundRow) => {
    if (options?.customerId && row.customerId !== options.customerId) return;
    if (!row.lines.length) return;
    const key = row.pickListId || `${row.orderId}:${row.completedAt}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, row);
      return;
    }
    if (row.lines.length > prev.lines.length) byKey.set(key, row);
  };

  // 1) Pick lists marcadas completadas
  {
    const { data: picks, error } = await supabase
      .from("pick_lists")
      .select("id,code,order_id,warehouse_id,completed_at,status,updated_at")
      .eq("status", "completada")
      .order("updated_at", { ascending: false })
      .limit(limit);

    if (error && !isLogisticsSchemaMissing(error)) throw error;

    const lists = (picks || []).filter((row) => {
      const when = row.completed_at || row.updated_at;
      return when ? String(when) >= since : true;
    });

    if (lists.length) {
      const orderIds = [...new Set(lists.map((row) => String(row.order_id)))];
      const pickIds = lists.map((row) => String(row.id));
      const [{ data: orders }, { data: lines }] = await Promise.all([
        supabase
          .from("orders")
          .select("id,code,customer_id,client_name")
          .in("id", orderIds),
        supabase
          .from("pick_list_lines")
          .select(
            "pick_list_id,product_name,brand,presentation_label,qty_picked,qty_requested,sort_order"
          )
          .in("pick_list_id", pickIds)
          .order("sort_order", { ascending: true }),
      ]);

      const orderMap = new Map(
        (orders || []).map((row) => [
          String(row.id),
          {
            code: String(row.code || ""),
            customerId: row.customer_id ? String(row.customer_id) : null,
            clientName: String(row.client_name || "Cliente"),
          },
        ])
      );

      const linesByPick = new Map<string, FieldOutboundLine[]>();
      for (const line of lines || []) {
        const qty =
          Number(line.qty_picked) || Number(line.qty_requested) || 0;
        if (qty <= 0) continue;
        pushLine(linesByPick, String(line.pick_list_id), {
          productName: String(line.product_name || "Producto"),
          brand: (line.brand as string | null) || null,
          presentationLabel: (line.presentation_label as string | null) || null,
          qtyPicked: qty,
        });
      }

      for (const pick of lists) {
        const order = orderMap.get(String(pick.order_id));
        if (!order) continue;
        const pickLines = linesByPick.get(String(pick.id)) || [];
        mergeRow({
          pickListId: String(pick.id),
          pickListCode: String(pick.code),
          completedAt: String(
            pick.completed_at || pick.updated_at || new Date().toISOString()
          ),
          warehouseId: String(pick.warehouse_id || ""),
          orderId: String(pick.order_id),
          orderCode: order.code,
          customerId: order.customerId,
          clientName: order.clientName,
          lines: pickLines,
          totalUnits: pickLines.reduce((sum, line) => sum + line.qtyPicked, 0),
        });
      }
    }
  }

  // 2) Pedidos ya listos con pick_list (cubre completed_at nulo / desfase)
  if (byKey.size < limit) {
    let readyQuery = supabase
      .from("orders")
      .select(
        "id,code,customer_id,client_name,pick_list_id,warehouse_id,status,updated_at"
      )
      .in("status", ["listo_despacho", "en_ruta", "entregado"])
      .not("pick_list_id", "is", null)
      .gte("updated_at", since)
      .order("updated_at", { ascending: false })
      .limit(limit);

    if (options?.customerId) {
      readyQuery = readyQuery.eq("customer_id", options.customerId);
    }

    const { data: readyOrders, error: readyError } = await readyQuery;
    if (readyError && !isLogisticsSchemaMissing(readyError)) throw readyError;

    const missingPickIds = [
      ...new Set(
        (readyOrders || [])
          .map((row) => row.pick_list_id as string | null)
          .filter((id): id is string => Boolean(id))
          .filter((id) => ![...byKey.values()].some((r) => r.pickListId === id))
      ),
    ];

    if (missingPickIds.length && readyOrders?.length) {
      const [{ data: picks }, { data: lines }] = await Promise.all([
        supabase
          .from("pick_lists")
          .select("id,code,order_id,warehouse_id,completed_at,updated_at,status")
          .in("id", missingPickIds),
        supabase
          .from("pick_list_lines")
          .select(
            "pick_list_id,product_name,brand,presentation_label,qty_picked,qty_requested,sort_order"
          )
          .in("pick_list_id", missingPickIds)
          .order("sort_order", { ascending: true }),
      ]);

      const orderByPick = new Map(
        (readyOrders || []).map((row) => [
          String(row.pick_list_id),
          {
            orderId: String(row.id),
            code: String(row.code || ""),
            customerId: row.customer_id ? String(row.customer_id) : null,
            clientName: String(row.client_name || "Cliente"),
            updatedAt: String(row.updated_at),
            warehouseId: row.warehouse_id ? String(row.warehouse_id) : "",
          },
        ])
      );

      const linesByPick = new Map<string, FieldOutboundLine[]>();
      for (const line of lines || []) {
        const qty =
          Number(line.qty_picked) || Number(line.qty_requested) || 0;
        if (qty <= 0) continue;
        pushLine(linesByPick, String(line.pick_list_id), {
          productName: String(line.product_name || "Producto"),
          brand: (line.brand as string | null) || null,
          presentationLabel: (line.presentation_label as string | null) || null,
          qtyPicked: qty,
        });
      }

      for (const pick of picks || []) {
        const order = orderByPick.get(String(pick.id));
        if (!order) continue;
        const pickLines = linesByPick.get(String(pick.id)) || [];
        mergeRow({
          pickListId: String(pick.id),
          pickListCode: String(pick.code || "—"),
          completedAt: String(
            pick.completed_at || pick.updated_at || order.updatedAt
          ),
          warehouseId: String(pick.warehouse_id || order.warehouseId || ""),
          orderId: order.orderId,
          orderCode: order.code,
          customerId: order.customerId,
          clientName: order.clientName,
          lines: pickLines,
          totalUnits: pickLines.reduce((sum, line) => sum + line.qtyPicked, 0),
        });
      }
    }
  }

  // 3) Movimientos de inventario picking_salida (última red de seguridad)
  if (byKey.size < limit) {
    const { data: moves, error: moveError } = await supabase
      .from("inventory_movements")
      .select(
        "id,product_id,presentation_id,delta,reason,created_at,warehouse_id,ref_type,ref_id"
      )
      .eq("reason", "picking_salida")
      .lt("delta", 0)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(Math.min(200, limit * 4));

    if (moveError && !isLogisticsSchemaMissing(moveError)) {
      // movimientos pueden no estar expuestos; no tumbar salidas
    } else if (moves?.length) {
      const orderCodes = [
        ...new Set(
          moves
            .filter((m) => m.ref_type === "order" && m.ref_id)
            .map((m) => String(m.ref_id))
        ),
      ];
      const pickRefIds = [
        ...new Set(
          moves
            .filter((m) => m.ref_type === "pick_list" && m.ref_id)
            .map((m) => String(m.ref_id))
        ),
      ];
      const productIds = [
        ...new Set(moves.map((m) => String(m.product_id)).filter(Boolean)),
      ];

      const [{ data: ordersByCode }, { data: picksById }, { data: products }] =
        await Promise.all([
          orderCodes.length
            ? supabase
                .from("orders")
                .select("id,code,customer_id,client_name,warehouse_id")
                .in("code", orderCodes)
            : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
          pickRefIds.length
            ? supabase
                .from("pick_lists")
                .select("id,code,order_id,warehouse_id")
                .in("id", pickRefIds)
            : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
          productIds.length
            ? supabase.from("products").select("id,name,brand").in("id", productIds)
            : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
        ]);

      const pickOrderIds = [
        ...new Set(
          (picksById || [])
            .map((p) => p.order_id as string | null)
            .filter((id): id is string => Boolean(id))
        ),
      ];
      const { data: ordersByPick } = pickOrderIds.length
        ? await supabase
            .from("orders")
            .select("id,code,customer_id,client_name,warehouse_id")
            .in("id", pickOrderIds)
        : { data: [] as Array<Record<string, unknown>> };

      const orderByCode = new Map(
        (ordersByCode || []).map((row) => [String(row.code), row])
      );
      const orderById = new Map(
        (ordersByPick || []).map((row) => [String(row.id), row])
      );
      const pickMap = new Map(
        (picksById || []).map((row) => [String(row.id), row])
      );
      const productMap = new Map(
        (products || []).map((row) => [String(row.id), row])
      );

      const bucket = new Map<
        string,
        {
          meta: {
            pickListId: string;
            pickListCode: string;
            completedAt: string;
            warehouseId: string;
            orderId: string;
            orderCode: string;
            customerId: string | null;
            clientName: string;
          };
          lines: FieldOutboundLine[];
        }
      >();

      for (const move of moves) {
        let order: Record<string, unknown> | undefined;
        let pickListId = "";
        let pickListCode = "—";

        if (move.ref_type === "order" && move.ref_id) {
          order = orderByCode.get(String(move.ref_id));
        } else if (move.ref_type === "pick_list" && move.ref_id) {
          const pick = pickMap.get(String(move.ref_id));
          if (pick) {
            pickListId = String(pick.id);
            pickListCode = String(pick.code || "—");
            order = orderById.get(String(pick.order_id));
          }
        }
        if (!order) continue;

        const key = pickListId || `mov:${String(order.id)}`;
        const product = productMap.get(String(move.product_id));
        const entry = bucket.get(key) || {
          meta: {
            pickListId: pickListId || `mov-${String(order.id)}`,
            pickListCode,
            completedAt: String(move.created_at),
            warehouseId: String(
              move.warehouse_id || order.warehouse_id || ""
            ),
            orderId: String(order.id),
            orderCode: String(order.code || ""),
            customerId: order.customer_id ? String(order.customer_id) : null,
            clientName: String(order.client_name || "Cliente"),
          },
          lines: [] as FieldOutboundLine[],
        };
        entry.lines.push({
          productName: String(product?.name || "Producto"),
          brand: (product?.brand as string | null) || null,
          presentationLabel: null,
          qtyPicked: Math.abs(Number(move.delta) || 0),
        });
        if (String(move.created_at) > entry.meta.completedAt) {
          entry.meta.completedAt = String(move.created_at);
        }
        bucket.set(key, entry);
      }

      for (const entry of bucket.values()) {
        mergeRow({
          ...entry.meta,
          lines: entry.lines,
          totalUnits: entry.lines.reduce((sum, line) => sum + line.qtyPicked, 0),
        });
      }
    }
  }

  return [...byKey.values()]
    .sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt)))
    .slice(0, limit);
}
