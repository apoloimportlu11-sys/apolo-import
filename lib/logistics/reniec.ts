const DEFAULT_URL = "https://api.decolecta.com/v1/reniec/dni?numero={dni}";

export class ReniecError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ReniecError";
    this.status = status;
  }
}

export type ReniecPerson = {
  documentId: string;
  name: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
};

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function pick(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = text(record[key]);
    if (value) return value;
  }
  return "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function personFrom(dni: string, payload: unknown): ReniecPerson | null {
  const root = asRecord(payload);
  if (!root) return null;
  if (root.success === false) return null;
  const record = asRecord(root.data) || root;
  const nombres = pick(record, ["nombres", "nombresCompletos", "first_name", "firstName"]);
  const apellidoPaterno = pick(record, ["apellidoPaterno", "apellido_paterno", "apePaterno", "first_last_name", "firstLastName"]);
  const apellidoMaterno = pick(record, ["apellidoMaterno", "apellido_materno", "apeMaterno", "second_last_name", "secondLastName"]);
  const completo = pick(record, ["nombreCompleto", "nombre_completo", "full_name", "fullName", "nombre"]);
  const name = [nombres, apellidoPaterno, apellidoMaterno].filter(Boolean).join(" ") || completo;
  if (name.length < 3) return null;
  const documentId = pick(record, ["numeroDocumento", "document_number", "documentNumber", "numero", "dni", "document"]) || dni;
  return {
    documentId: documentId.replace(/\D/g, "") || dni,
    name,
    nombres,
    apellidoPaterno,
    apellidoMaterno,
  };
}

export async function lookupReniecDni(raw: string): Promise<ReniecPerson> {
  const dni = raw.replace(/\D/g, "");
  if (!/^\d{8}$/.test(dni)) {
    throw new ReniecError("El DNI debe tener 8 dígitos.");
  }

  const key = process.env.RENIEC_API_KEY?.trim();
  if (!key) {
    throw new ReniecError("Falta RENIEC_API_KEY en el servidor.", 503);
  }

  const template = (process.env.RENIEC_API_URL || DEFAULT_URL).trim();
  const method = (process.env.RENIEC_API_METHOD || "GET").toUpperCase();
  const url = template.split("{dni}").join(dni);
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new ReniecError("RENIEC_API_URL no es válida.", 503);
  }
  if (target.protocol !== "https:") {
    throw new ReniecError("RENIEC_API_URL tiene que usar https.", 503);
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    Accept: "application/json",
  };
  const init: RequestInit = {
    method,
    headers,
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  };
  if (method === "POST") {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify({ dni, numero: dni });
  }

  let response: Response;
  try {
    response = await fetch(target, init);
  } catch {
    throw new ReniecError("No se pudo consultar RENIEC.", 502);
  }

  const payload = await response.json().catch(() => null);
  if (response.status === 401 || response.status === 403) {
    throw new ReniecError("La API key de RENIEC fue rechazada.", 502);
  }
  if (response.status === 404 || response.status === 422) {
    throw new ReniecError("RENIEC no encontró ese DNI.");
  }
  if (response.status === 429) {
    throw new ReniecError("RENIEC limitó las consultas. Espera un momento.", 429);
  }
  if (!response.ok) {
    throw new ReniecError("RENIEC no respondió bien. Inténtalo de nuevo.", 502);
  }

  const person = personFrom(dni, payload);
  if (!person) {
    throw new ReniecError(
      response.ok ? "La consulta respondió sin el nombre." : "RENIEC no encontró ese DNI."
    );
  }
  return person;
}
