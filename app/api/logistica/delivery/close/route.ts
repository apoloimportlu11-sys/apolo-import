import { NextResponse } from "next/server";
import { z } from "zod";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { requireStaffFromRequest } from "@/lib/require-admin";
import { closeDeliveryStop } from "@/lib/logistics/delivery-close";
import { createServerSupabase } from "@/lib/supabase-server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase-env";

const bodySchema = z.object({
  stopId: z.string().uuid(),
  status: z.enum(["entregado", "parcial", "fallido"]),
  actorLat: z.number().finite().nullable().optional(),
  actorLng: z.number().finite().nullable().optional(),
  hintDestLat: z.number().finite().nullable().optional(),
  hintDestLng: z.number().finite().nullable().optional(),
  receivedByName: z.string().trim().max(160).nullable().optional(),
  receivedByDoc: z.string().trim().max(40).nullable().optional(),
  receivedByRelation: z.string().trim().max(40).nullable().optional(),
  collectionMethod: z
    .enum(["efectivo", "transferencia", "yape", "iap", "ninguno"])
    .nullable()
    .optional(),
  collectionAmount: z.number().finite().nullable().optional(),
  bounceReason: z.string().trim().max(500).nullable().optional(),
  podNotes: z.string().trim().max(1000).nullable().optional(),
  bypassGeofence: z.boolean().optional(),
});

function corsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "*";
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

export async function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req) });
}

export async function POST(req: Request) {
  const headers = corsHeaders(req);
  try {
    const staff = await requireStaffFromRequest(req);
    if (!staff.ok) {
      return NextResponse.json(
        { message: staff.message },
        { status: staff.status, headers }
      );
    }

    const limited = rateLimit(
      clientKey(req, `delivery-close:${staff.userId}`),
      60,
      60_000
    );
    if (!limited.ok) {
      return NextResponse.json(
        { message: "Demasiados cierres. Espera un momento." },
        {
          status: 429,
          headers: {
            ...headers,
            "Retry-After": String(limited.retryAfterSec),
          },
        }
      );
    }

    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Datos inválidos", issues: parsed.error.flatten() },
        { status: 400, headers }
      );
    }

    const auth = req.headers.get("authorization") || "";
    const bearer = auth.replace(/^Bearer\s+/i, "").trim();
    let userClient;
    if (bearer) {
      userClient = createClient(getSupabaseUrl(), getSupabaseAnonKey(), {
        global: { headers: { Authorization: `Bearer ${bearer}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
    } else {
      userClient = await createServerSupabase();
    }

    const admin = getSupabaseAdmin();
    const result = await closeDeliveryStop(userClient, admin, {
      stopId: parsed.data.stopId,
      actorId: staff.userId,
      actorRole: staff.role,
      status: parsed.data.status,
      actorLat: parsed.data.actorLat ?? null,
      actorLng: parsed.data.actorLng ?? null,
      hintDestLat: parsed.data.hintDestLat ?? null,
      hintDestLng: parsed.data.hintDestLng ?? null,
      receivedByName: parsed.data.receivedByName ?? null,
      receivedByDoc: parsed.data.receivedByDoc ?? null,
      receivedByRelation: parsed.data.receivedByRelation ?? null,
      collectionMethod: parsed.data.collectionMethod ?? null,
      collectionAmount: parsed.data.collectionAmount ?? null,
      bounceReason: parsed.data.bounceReason ?? null,
      podNotes: parsed.data.podNotes ?? null,
      bypassGeofence: Boolean(parsed.data.bypassGeofence) && staff.role !== "repartidor",
    });

    return NextResponse.json({ ok: true, ...result }, { headers });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "No se pudo cerrar la entrega";
    const status = /radio|GPS|geocod|motivo|quién|asignada|menos de \d+ m|del local|ya está cerrada|no encontrada|distancia|en curso|recojo|transporte/i.test(
      message
    )
      ? 400
      : 500;
    return NextResponse.json({ message }, { status, headers });
  }
}
