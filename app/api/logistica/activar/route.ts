import { NextResponse } from "next/server";
import { z } from "zod";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { consumeActivationToken } from "@/lib/logistics/staff-accounts";

const schema = z.object({
  token: z.string().trim().min(20).max(200),
  password: z.string().min(8).max(72),
});

export async function POST(req: Request) {
  const limited = rateLimit(clientKey(req, "staff-activate"), 8, 10 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json(
      { message: "Demasiados intentos. Espera unos minutos." },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } }
    );
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { message: "El código no sirve o la contraseña es demasiado corta." },
      { status: 400 }
    );
  }

  try {
    await consumeActivationToken(parsed.data.token, parsed.data.password);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo activar la cuenta.";
    return NextResponse.json({ message }, { status: 400 });
  }
}
