import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff } from "@/lib/require-admin";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { lookupReniecDni, ReniecError } from "@/lib/logistics/reniec";

const schema = z.object({
  documentId: z.string().trim().min(8).max(12),
});

export async function POST(req: Request) {
  const staff = await requireStaff();
  if (!staff.ok) {
    return NextResponse.json({ message: staff.message }, { status: staff.status });
  }
  if (staff.role !== "admin" && staff.role !== "supervisor") {
    return NextResponse.json({ message: "Sin permiso para consultar DNI." }, { status: 403 });
  }

  const limited = rateLimit(clientKey(req, `reniec:${staff.userId}`), 30, 10 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json({ message: "Demasiadas consultas de DNI. Espera un momento." }, { status: 429 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ message: "El DNI debe tener 8 dígitos." }, { status: 400 });
  }

  try {
    const person = await lookupReniecDni(parsed.data.documentId);
    return NextResponse.json(person);
  } catch (error) {
    if (error instanceof ReniecError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    return NextResponse.json({ message: "No se pudo consultar el DNI." }, { status: 500 });
  }
}
