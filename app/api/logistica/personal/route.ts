import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff } from "@/lib/require-admin";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import {
  STAFF_FIELD_ROLES,
  issueStaffAccount,
  setStaffActive,
} from "@/lib/logistics/staff-accounts";
import { lookupReniecDni, ReniecError } from "@/lib/logistics/reniec";
import { buildStaffLoginCode } from "@/lib/logistics/staff-login-code";

const createSchema = z.object({
  name: z.string().trim().min(2).max(120),
  role: z.enum(STAFF_FIELD_ROLES),
  documentId: z.string().trim().max(20).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  hireDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

const statusSchema = z.object({
  userId: z.string().uuid(),
  active: z.boolean(),
});

function blank(value: string | null | undefined) {
  const text = (value || "").trim();
  return text ? text : null;
}

export async function POST(req: Request) {
  const staff = await requireStaff();
  if (!staff.ok) {
    return NextResponse.json({ message: staff.message }, { status: staff.status });
  }
  if (staff.role !== "admin" && staff.role !== "supervisor") {
    return NextResponse.json({ message: "Sin permiso para dar de alta personal." }, { status: 403 });
  }

  const limited = rateLimit(clientKey(req, `staff-create:${staff.userId}`), 20, 60 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json({ message: "Demasiados altas. Espera un momento." }, { status: 429 });
  }

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ message: "Revisa el nombre y el rol." }, { status: 400 });
  }

  try {
    const identityRole = parsed.data.role === "vendor" || parsed.data.role === "repartidor";
    let name = parsed.data.name.trim();
    let documentId = blank(parsed.data.documentId);
    let nombres: string | null = null;
    let apellidoPaterno: string | null = null;
    let apellidoMaterno: string | null = null;
    if (identityRole) {
      const dni = (documentId || "").replace(/\D/g, "");
      const person = await lookupReniecDni(dni);
      name = person.name;
      documentId = person.documentId;
      nombres = person.nombres;
      apellidoPaterno = person.apellidoPaterno;
      apellidoMaterno = person.apellidoMaterno;
    }
    const employeeCode = buildStaffLoginCode({ nombres, apellidoPaterno, apellidoMaterno, name, documentId });
    const created = await issueStaffAccount({
      actor: staff.role,
      actorEmail: staff.email,
      name,
      role: parsed.data.role,
      documentId,
      phone: blank(parsed.data.phone),
      employeeCode,
      hireDate: parsed.data.hireDate || null,
      notes: blank(parsed.data.notes),
    });
    return NextResponse.json({
      user: created.user,
      loginCode: created.user?.employee_code || employeeCode,
      accessKey: created.accessKey,
    });
  } catch (error) {
    if (error instanceof ReniecError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : "No se pudo crear la ficha.";
    const missing = /schema cache|does not exist|employee_code|document_id/i.test(message);
    return NextResponse.json(
      {
        message: missing ? "Falta ejecutar 012_staff_profile.sql en Supabase." : message,
      },
      { status: missing ? 503 : 400 }
    );
  }
}

export async function PATCH(req: Request) {
  const staff = await requireStaff();
  if (!staff.ok) {
    return NextResponse.json({ message: staff.message }, { status: staff.status });
  }
  if (staff.role !== "admin" && staff.role !== "supervisor") {
    return NextResponse.json({ message: "Sin permiso." }, { status: 403 });
  }
  const parsed = statusSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ message: "No se entendió el cambio." }, { status: 400 });
  }
  try {
    await setStaffActive({
      actor: staff.role,
      actorEmail: staff.email,
      userId: parsed.data.userId,
      active: parsed.data.active,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo cambiar el estado.";
    return NextResponse.json({ message }, { status: 400 });
  }
}

