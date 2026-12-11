/** Mean Earth radius in kilometres (IUGG). */
export const EARTH_RADIUS_KM = 6371.0088;

export interface LatLng {
  /** Latitude in decimal degrees, in [-90, 90]. */
  readonly lat: number;
  /** Longitude in decimal degrees, in [-180, 180]. */
  readonly lng: number;
}

const DEG_TO_RAD = Math.PI / 180;

/** Return true if a coordinate has finite lat in [-90, 90] and lng in [-180, 180]. */
export function isValidLatLng(point: LatLng): boolean {
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= -90 &&
    point.lat <= 90 &&
    point.lng >= -180 &&
    point.lng <= 180
  );
}

/**
 * Great-circle distance in kilometres between two WGS84 latitude/longitude
 * points using the haversine formula.
 */
export function greatCircleKm(a: LatLng, b: LatLng): number {
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;

  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);

  const h =
    sinHalfLat * sinHalfLat +
    Math.cos(lat1) * Math.cos(lat2) * sinHalfLng * sinHalfLng;

  // Clamp to [0, 1] to guard against floating-point overshoot at antipodes.
  const clamped = Math.min(1, Math.max(0, h));
  const centralAngle = 2 * Math.atan2(Math.sqrt(clamped), Math.sqrt(1 - clamped));

  return EARTH_RADIUS_KM * centralAngle;
}
