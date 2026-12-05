import { NextResponse } from "next/server";
import { z } from "zod";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { requireStaff } from "@/lib/require-admin";
import { isLogisticsRole } from "@/lib/logistics-access";
import {
  buildGeocodeQueries,
  parseNominatimResult,
  type GeocodeResult,
} from "@/lib/logistics/geocode";

const bodySchema = z.object({
  address: z.string().trim().max(240).optional().nullable(),
  zone: z.string().trim().max(120).optional().nullable(),
  city: z.string().trim().max(120).optional().nullable(),
  name: z.string().trim().max(160).optional().nullable(),
  customerId: z.string().trim().max(80).optional().nullable(),
});

async function nominatimSearch(query: string) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "1");
  url.searchParams.set("countrycodes", "pe");

  const response = await fetch(url.toString(), {
    headers: {
      Accept: "application/json",
      "User-Agent": "ApoloLogistica/1.0 (campo; contacto apolo lubricantes)",
    },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Nominatim respondió ${response.status}`);
  }
  return response.json();
}

function classifyPrecision(
  query: string,
  address: string
): GeocodeResult["precision"] {
  if (address && query.toLowerCase().includes(address.toLowerCase())) {
    return "street";
  }
  if (/tambo|chilca|huancayo/i.test(query)) return "zone";
  return "city";
}

export async function POST(req: Request) {
  try {
    const staff = await requireStaff();
    if (!staff.ok) {
      return NextResponse.json({ message: staff.message }, { status: staff.status });
    }
    if (!isLogisticsRole(staff.role)) {
      return NextResponse.json(
        { message: "Sin permiso de logística" },
        { status: 403 }
      );
    }

    const limited = rateLimit(
      clientKey(req, `logistica-geocode:${staff.userId}`),
      200,
      60_000
    );
    if (!limited.ok) {
      return NextResponse.json(
        { message: "Demasiadas geocodificaciones. Espera un momento." },
        {
          status: 429,
          headers: { "Retry-After": String(limited.retryAfterSec) },
        }
      );
    }

    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Datos inválidos", errors: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const address = (parsed.data.address || "").trim();
    const allQueries = buildGeocodeQueries(parsed.data);
    if (allQueries.length === 0) {
      return NextResponse.json(
        { message: "Sin dirección para geocodificar" },
        { status: 400 }
      );
    }

    // Máx. 3 intentos: 1–2 con calle + 1 zona/ciudad (respeta Nominatim ~1/s).
    const queries = allQueries.slice(0, address ? 3 : 2);
    let lastError: string | null = null;

    for (let i = 0; i < queries.length; i += 1) {
      const query = queries[i];
      const precision = classifyPrecision(query, address);
      try {
        const json = await nominatimSearch(query);
        const hit = parseNominatimResult(
          json,
          query,
          precision,
          parsed.data.customerId
        );
        if (hit) {
          return NextResponse.json({
            lat: hit.lat,
            lng: hit.lng,
            displayName: hit.displayName,
            query: hit.query,
            precision: hit.precision,
          });
        }
      } catch (error: unknown) {
        lastError =
          error instanceof Error ? error.message : "Error Nominatim";
      }
      if (i < queries.length - 1) {
        await new Promise((r) => setTimeout(r, 1100));
      }
    }

    return NextResponse.json(
      {
        message: lastError || "No se encontró la dirección",
        query: queries[0],
        tried: queries.length,
      },
      { status: 404 }
    );
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Error al geocodificar";
    return NextResponse.json({ message }, { status: 500 });
  }
}
