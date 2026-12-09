const EARTH_RADIUS_M = 6371000;

function assertValidCoords(point, label) {
  if (!point || typeof point !== "object") {
    throw new TypeError(`Invalid ${label} coordinates: expected { lat, lng } object.`);
  }
  const { lat, lng } = point;
  if (
    typeof lat !== "number" ||
    typeof lng !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    throw new TypeError(`Invalid ${label} coordinates: lat and lng must be finite numbers.`);
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new TypeError(
      `Invalid ${label} coordinates: lat must be in [-90, 90] and lng in [-180, 180].`
    );
  }
}

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

/**
 * Computes great-circle distance in meters between two { lat, lng } points.
 */
export function haversineMeters(a, b) {
  assertValidCoords(a, "first");
  assertValidCoords(b, "second");

  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));

  return EARTH_RADIUS_M * c;
}
