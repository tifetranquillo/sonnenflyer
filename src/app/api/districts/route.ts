import { eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { READ_CACHE } from "@/lib/cache";
import { district, segment, street } from "@/lib/db/schema";
import { rankDistricts } from "@/lib/districts/suggest";
import type { LngLat } from "@/lib/geo";

const DEFAULT_LIMIT = 30;

/**
 * GET /api/districts?ring=1&limit=30
 * Revier-Vorschläge in der Reihenfolge, in der sie abgearbeitet werden
 * sollten — plus ein grobes Straßen-Gerippe für die Mini-Karte.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const ring = url.searchParams.get("ring");
  const limit = Number(url.searchParams.get("limit") ?? DEFAULT_LIMIT);

  const all = db
    .select({
      id: district.id,
      name: district.name,
      city: district.city,
      ring: district.ring,
      score: district.score,
      confidence: district.confidence,
      coveragePct: district.coveragePct,
      houseCount: district.houseCount,
      segmentCount: district.segmentCount,
      lengthM: district.lengthM,
      routeM: district.routeM,
      distanceFromCenterM: district.distanceFromCenterM,
      estMinutes: district.estMinutes,
      centerLat: district.centerLat,
      centerLng: district.centerLng,
    })
    .from(district)
    .all();

  // Die Ring-Logik braucht alle Reviere, auch wenn gefiltert angezeigt wird.
  const { districts, rings, activeRing } = rankDistricts(all);

  const visible = (ring !== null ? districts.filter((d) => d.ring === Number(ring)) : districts)
    .slice(0, Number.isFinite(limit) ? Math.max(1, limit) : DEFAULT_LIMIT);

  const extras = outlinesFor(visible.map((d) => d.id));

  return NextResponse.json(
    {
      rings,
      activeRing,
      total: all.length,
      districts: visible.map((d) => ({
        ...d,
        skeleton: extras.get(d.id)?.skeleton ?? [],
        streets: extras.get(d.id)?.streets ?? [],
      })),
    },
    { headers: { "Cache-Control": READ_CACHE } },
  );
}

export type SkeletonLine = { line: [LngLat, LngLat]; status: string };

type Outline = { skeleton: SkeletonLine[]; streets: string[] };

/**
 * Jeder Abschnitt auf seine Luftlinie reduziert, dazu die Straßennamen.
 * Das reicht für ein erkennbares Straßenbild im Daumennagel und bleibt
 * klein genug für eine Liste.
 */
function outlinesFor(ids: number[]): Map<number, Outline> {
  const result = new Map<number, Outline>();
  if (ids.length === 0) return result;

  const rows = db
    .select({
      districtId: segment.districtId,
      geometry: segment.geometry,
      status: segment.status,
      houseCount: segment.houseCount,
      name: street.name,
    })
    .from(segment)
    .innerJoin(street, eq(segment.streetId, street.id))
    .where(ids.length === 1 ? eq(segment.districtId, ids[0]) : inArray(segment.districtId, ids))
    .all();

  const round = (n: number) => Math.round(n * 1e5) / 1e5;
  const weights = new Map<number, Map<string, number>>();

  for (const row of rows) {
    if (row.districtId === null) continue;
    const coords = JSON.parse(row.geometry) as LngLat[];
    if (coords.length < 2) continue;
    const start = coords[0];
    const end = coords[coords.length - 1];

    const entry = result.get(row.districtId) ?? { skeleton: [], streets: [] };
    entry.skeleton.push({
      line: [
        [round(start[0]), round(start[1])],
        [round(end[0]), round(end[1])],
      ],
      status: row.status,
    });
    result.set(row.districtId, entry);

    const byStreet = weights.get(row.districtId) ?? new Map<string, number>();
    byStreet.set(row.name, (byStreet.get(row.name) ?? 0) + row.houseCount + 1);
    weights.set(row.districtId, byStreet);
  }

  for (const [id, byStreet] of weights) {
    const entry = result.get(id);
    if (!entry) continue;
    entry.streets = [...byStreet.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
  }

  return result;
}
