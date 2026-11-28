export type LngLat = [number, number];

const EARTH_RADIUS_M = 6371008.8;
const DEG = Math.PI / 180;

export function haversineM(a: LngLat, b: LngLat): number {
  const lat1 = a[1] * DEG;
  const lat2 = b[1] * DEG;
  const dLat = lat2 - lat1;
  const dLng = (b[0] - a[0]) * DEG;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function lineLengthM(line: LngLat[]): number {
  let total = 0;
  for (let i = 1; i < line.length; i++) total += haversineM(line[i - 1], line[i]);
  return total;
}

/**
 * Local equirectangular projection in metres around a reference latitude.
 * Accurate enough for the few-kilometre distances this app deals with and
 * lets all the geometry below run as plain planar maths.
 */
export function toLocal(p: LngLat, refLat: number): [number, number] {
  const k = Math.cos(refLat * DEG);
  return [p[0] * DEG * EARTH_RADIUS_M * k, p[1] * DEG * EARTH_RADIUS_M];
}

export function bbox(line: LngLat[]) {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of line) {
    if (lng < minLng) minLng = lng;
    if (lat < minLat) minLat = lat;
    if (lng > maxLng) maxLng = lng;
    if (lat > maxLat) maxLat = lat;
  }
  return { minLng, minLat, maxLng, maxLat };
}

export function centroid(points: LngLat[]): LngLat {
  let lng = 0;
  let lat = 0;
  for (const p of points) {
    lng += p[0];
    lat += p[1];
  }
  return [lng / points.length, lat / points.length];
}

/** Midpoint along the line by arc length, not by vertex count. */
export function lineMidpoint(line: LngLat[]): LngLat {
  const half = lineLengthM(line) / 2;
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    const d = haversineM(line[i - 1], line[i]);
    if (walked + d >= half) {
      const t = d === 0 ? 0 : (half - walked) / d;
      return [
        line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t,
        line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t,
      ];
    }
    walked += d;
  }
  return line[line.length - 1];
}

/** Perpendicular distance from a point to a 2-point segment, in metres. */
export function pointToSegmentM(p: LngLat, a: LngLat, b: LngLat): number {
  const refLat = p[1];
  const [px, py] = toLocal(p, refLat);
  const [ax, ay] = toLocal(a, refLat);
  const [bx, by] = toLocal(b, refLat);
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function pointToLineM(p: LngLat, line: LngLat[]): number {
  let min = Infinity;
  for (let i = 1; i < line.length; i++) {
    const d = pointToSegmentM(p, line[i - 1], line[i]);
    if (d < min) min = d;
  }
  return min;
}

/**
 * Projects a point onto a polyline and returns how far along the line the
 * closest point sits, as a fraction of total length, plus the distance to it.
 */
export function projectOnLine(
  p: LngLat,
  line: LngLat[],
): { fraction: number; distanceM: number } {
  const refLat = p[1];
  const [px, py] = toLocal(p, refLat);
  const local = line.map((c) => toLocal(c, refLat));

  const cum: number[] = [0];
  for (let i = 1; i < local.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(local[i][0] - local[i - 1][0], local[i][1] - local[i - 1][1]));
  }
  const total = cum[cum.length - 1];
  if (total === 0) return { fraction: 0, distanceM: Math.hypot(px - local[0][0], py - local[0][1]) };

  let best = { fraction: 0, distanceM: Infinity };
  for (let i = 1; i < local.length; i++) {
    const [ax, ay] = local[i - 1];
    const [bx, by] = local[i];
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    if (d < best.distanceM) {
      best = { fraction: (cum[i - 1] + t * Math.sqrt(lenSq)) / total, distanceM: d };
    }
  }
  return best;
}

/** Shoelace area of a closed ring in square metres. */
export function polygonAreaM2(ring: LngLat[]): number {
  if (ring.length < 3) return 0;
  const refLat = ring[0][1];
  const local = ring.map((c) => toLocal(c, refLat));
  let sum = 0;
  for (let i = 0; i < local.length; i++) {
    const [x1, y1] = local[i];
    const [x2, y2] = local[(i + 1) % local.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

/** Andrew's monotone chain. Returns a closed ring. */
export function convexHull(points: LngLat[]): LngLat[] {
  if (points.length < 3) return points.slice();
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: LngLat, a: LngLat, b: LngLat) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

  const lower: LngLat[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0)
      lower.pop();
    lower.push(p);
  }
  const upper: LngLat[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0)
      upper.pop();
    upper.push(p);
  }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  return hull.concat([hull[0]]);
}

export function pointInPolygon(p: LngLat, ring: LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export const RINGS = [1000, 3000, 7000, 15000] as const;

export function ringOf(distanceM: number): number {
  for (let i = 0; i < RINGS.length; i++) if (distanceM <= RINGS[i]) return i;
  return RINGS.length;
}
