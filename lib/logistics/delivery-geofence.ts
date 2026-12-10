import { haversineMeters } from "@/lib/logistics/geo";

/** Radio de entrega (metros). Holgura sobre presencia de visitas (100 m). */
export const DELIVERY_GEOFENCE_RADIUS_M = 120;

export type GeofenceCheck = {
  ok: boolean;
  meters: number | null;
  required: boolean;
  message: string | null;
};

export function checkDeliveryGeofence(input: {
  destLat: number | null | undefined;
  destLng: number | null | undefined;
  actorLat: number | null | undefined;
  actorLng: number | null | undefined;
  /** Si true, exige GPS de destino y presencia en radio. */
  enforce: boolean;
  radiusM?: number;
}): GeofenceCheck {
  const radius = input.radiusM ?? DELIVERY_GEOFENCE_RADIUS_M;
  const hasDest =
    input.destLat != null &&
    input.destLng != null &&
    Number.isFinite(Number(input.destLat)) &&
    Number.isFinite(Number(input.destLng));

  if (!hasDest) {
    if (!input.enforce) {
      return {
        ok: true,
        meters: null,
        required: false,
        message: null,
      };
    }
    return {
      ok: false,
      meters: null,
      required: true,
      message:
        "Esta parada no tiene GPS del local. Pide a logística que geocodifique antes de entregar.",
    };
  }

  if (input.actorLat == null || input.actorLng == null) {
    return {
      ok: false,
      meters: null,
      required: true,
      message: "Activa el GPS para registrar la entrega en el establecimiento.",
    };
  }

  const meters = Math.round(
    haversineMeters(
      { lat: Number(input.actorLat), lng: Number(input.actorLng) },
      { lat: Number(input.destLat), lng: Number(input.destLng) }
    )
  );

  if (!Number.isFinite(meters)) {
    return {
      ok: false,
      meters: null,
      required: true,
      message: "No se pudo calcular la distancia al local.",
    };
  }

  if (meters > radius) {
    return {
      ok: false,
      meters,
      required: true,
      message: `Debes estar a menos de ${radius} m del local (ahora ~${meters} m).`,
    };
  }

  return { ok: true, meters, required: true, message: null };
}
