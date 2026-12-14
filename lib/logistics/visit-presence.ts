/**
 * Contrato de presencia GPS para auditoría (Task D).
 * Sin bloqueo móvil ni botón "sin verificación" todavía — solo derivación + badges web.
 */

/** El vendedor debe estar a ≤ 25 m del local para registrar visitas y pedidos (app móvil). */
export const PRESENCE_RADIUS_METERS = 25;

export type VisitPresenceStatus =
  | "en_radio"
  | "fuera_de_radio"
  | "sin_verificacion";

export const VISIT_PRESENCE_LABELS: Record<VisitPresenceStatus, string> = {
  en_radio: "En radio",
  fuera_de_radio: "Fuera de radio",
  sin_verificacion: "Sin verificación",
};

export const SIN_VERIFICACION_TAG = "[sin_verificacion]";

export type PresenceInput = {
  checkinLat?: number | null;
  checkinLng?: number | null;
  localLat?: number | null;
  localLng?: number | null;
  distanceMeters?: number | null;
  /** Flag SQL 020 o nota con `[sin_verificacion]`. */
  unverifiedOverride?: boolean | null;
  notes?: string | null;
};

export function notesHasSinVerificacion(notes?: string | null) {
  return Boolean(notes && notes.includes(SIN_VERIFICACION_TAG));
}

function isFiniteCoord(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0)
  );
}

/**
 * Deriva estado de presencia a partir del check-in vs GPS del local.
 * Umbral por defecto: {@link PRESENCE_RADIUS_METERS} m.
 */
export function deriveVisitPresence(
  input: PresenceInput,
  radiusMeters = PRESENCE_RADIUS_METERS
): {
  status: VisitPresenceStatus;
  label: string;
  distanceMeters: number | null;
  radiusMeters: number;
} {
  const override =
    Boolean(input.unverifiedOverride) || notesHasSinVerificacion(input.notes);
  if (override) {
    return {
      status: "sin_verificacion",
      label: VISIT_PRESENCE_LABELS.sin_verificacion,
      distanceMeters:
        typeof input.distanceMeters === "number" && Number.isFinite(input.distanceMeters)
          ? Math.round(input.distanceMeters)
          : null,
      radiusMeters,
    };
  }

  const hasCheckin = isFiniteCoord(input.checkinLat, input.checkinLng);
  const hasLocal = isFiniteCoord(input.localLat, input.localLng);
  const distance =
    typeof input.distanceMeters === "number" && Number.isFinite(input.distanceMeters)
      ? Math.round(input.distanceMeters)
      : null;

  if (!hasCheckin || !hasLocal || distance == null) {
    return {
      status: "sin_verificacion",
      label: VISIT_PRESENCE_LABELS.sin_verificacion,
      distanceMeters: distance,
      radiusMeters,
    };
  }

  if (distance <= radiusMeters) {
    return {
      status: "en_radio",
      label: VISIT_PRESENCE_LABELS.en_radio,
      distanceMeters: distance,
      radiusMeters,
    };
  }

  return {
    status: "fuera_de_radio",
    label: VISIT_PRESENCE_LABELS.fuera_de_radio,
    distanceMeters: distance,
    radiusMeters,
  };
}

export function presenceBadgeClass(status: VisitPresenceStatus): string {
  if (status === "en_radio") return "bg-emerald-100 text-emerald-800";
  if (status === "fuera_de_radio") return "bg-amber-100 text-amber-950";
  return "bg-[var(--logistica-canvas)] text-[var(--logistica-muted)]";
}
