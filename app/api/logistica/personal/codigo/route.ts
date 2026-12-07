import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff } from "@/lib/require-admin";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { reissueStaffAccessKey } from "@/lib/logistics/staff-accounts";

const schema = z.object({
  userId: z.string().uuid(),
});

export async function POST(req: Request) {
  const staff = await requireStaff();
  if (!staff.ok) {
    return NextResponse.json({ message: staff.message }, { status: staff.status });
  }
  if (staff.role !== "admin" && staff.role !== "supervisor") {
    return NextResponse.json({ message: "Sin permiso para emitir claves." }, { status: 403 });
  }

  const limited = rateLimit(clientKey(req, `staff-code:${staff.userId}`), 30, 60 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json({ message: "Demasiadas claves. Espera un momento." }, { status: 429 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ message: "Falta la ficha." }, { status: 400 });
  }

  try {
    const issued = await reissueStaffAccessKey({
      actor: staff.role,
      actorEmail: staff.email,
      userId: parsed.data.userId,
    });
    return NextResponse.json({
      name: issued.name,
      email: issued.email,
      loginCode: issued.employeeCode,
      accessKey: issued.accessKey,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo emitir la clave.";
    return NextResponse.json({ message }, { status: 400 });
  }
}
