type Point = { lat: number; lng: number };

/** Straight-line (haversine) distance in metres. */
export function distanceM(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)));
}

/** 430 → '430 m', 1240 → '1.2 km'. */
export const formatDistance = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);

/** GPS readings worse than this (in metres) can't tell inside from outside the delivery area. */
export const WEAK_ACCURACY_M = 100;

/**
 * "Use my current location": is this reading inside the delivery area?
 * 'weak' = not exact enough to say; but if even the nearest point it could be is outside, it's 'far'.
 */
export function judgeFix(distance: number, accuracy: number, radius: number): 'ok' | 'far' | 'weak' {
  if (accuracy > WEAK_ACCURACY_M) return distance - accuracy > radius ? 'far' : 'weak';
  return distance <= radius ? 'ok' : 'far';
}
