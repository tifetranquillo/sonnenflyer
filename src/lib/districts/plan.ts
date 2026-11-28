import { and, asc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/lib/db";
import { district, segment, street } from "@/lib/db/schema";
import { AREA } from "@/lib/config";
import { bbox, type LngLat } from "@/lib/geo";
import { planRoute, type PlannedRoute } from "@/lib/routing";
import { estimateMinutes } from "@/lib/scoring";

export type DistrictSegment = {
  id: number;
  name: string;
  idx: number;
  geometry: LngLat[];
  lengthM: number;
  houseCount: number;
  score: number;
  status: string;
  scoreBreakdown: Record<string, number>;
};

export function loadDistrictSegments(districtId: number): DistrictSegment[] {
  return db
    .select({
      id: segment.id,
      name: street.name,
      idx: segment.idx,
      geometry: segment.geometry,
      lengthM: segment.lengthM,
      houseCount: segment.houseCount,
      score: segment.score,
      status: segment.status,
      scoreBreakdown: segment.scoreBreakdown,
    })
    .from(segment)
    .innerJoin(street, eq(segment.streetId, street.id))
    .where(eq(segment.districtId, districtId))
    .orderBy(asc(street.name), asc(segment.idx))
    .all()
    .map((row) => ({
      ...row,
      geometry: JSON.parse(row.geometry) as LngLat[],
      scoreBreakdown: JSON.parse(row.scoreBreakdown) as Record<string, number>,
    }));
}

/**
 * Die Straßen zwischen den Revier-Abschnitten. Ein Revier besteht nur aus
 * Abschnitten mit Haushalten; ohne die Verbindungen dazwischen zerfiele der
 * Routen-Graph in Einzelstücke und jeder Abschnitt müsste doppelt gelaufen
 * werden.
 */
export function loadConnectors(segments: DistrictSegment[]): DistrictSegment[] {
  if (segments.length === 0) return [];

  const b = bbox(segments.flatMap((s) => s.geometry));
  const pad = CONNECTOR_PAD_M / 111_320;

  return db
    .select({
      id: segment.id,
      name: street.name,
      idx: segment.idx,
      geometry: segment.geometry,
      lengthM: segment.lengthM,
      houseCount: segment.houseCount,
      score: segment.score,
      status: segment.status,
      scoreBreakdown: segment.scoreBreakdown,
    })
    .from(segment)
    .innerJoin(street, eq(segment.streetId, street.id))
    // Keine Filterung auf das Revier: Verbindungsstraßen haben meist gar
    // kein Revier, und doppelte Abschnitte verwirft `buildGraph` ohnehin.
    .where(
      and(
        lte(segment.minLng, b.maxLng + pad),
        gte(segment.maxLng, b.minLng - pad),
        lte(segment.minLat, b.maxLat + pad),
        gte(segment.maxLat, b.minLat - pad),
      ),
    )
    .all()
    .map((row) => ({
      ...row,
      geometry: JSON.parse(row.geometry) as LngLat[],
      scoreBreakdown: JSON.parse(row.scoreBreakdown) as Record<string, number>,
    }));
}

/** Puffer um das Revier, in dem nach Verbindungsstraßen gesucht wird. */
const CONNECTOR_PAD_M = 300;

export type DistrictPlan = {
  segments: DistrictSegment[];
  route: PlannedRoute;
  /** Laufzeit des Rundkurses inklusive Zeit an den Haustüren. */
  estMinutes: number;
};

/**
 * Rundkurs durch ein Revier, beginnend am Punkt, der dem Gebietsmittelpunkt
 * am nächsten liegt. Bereits erledigte Abschnitte bleiben in der Route — sie
 * liegen auf dem Weg und ein Umweg um sie herum kostet mehr als er spart.
 */
export function planDistrict(districtId: number, entry: LngLat = [AREA.lng, AREA.lat]): DistrictPlan {
  const segments = loadDistrictSegments(districtId);
  const route = planRoute(segments, entry, loadConnectors(segments));
  const houseCount = segments.reduce((n, s) => n + s.houseCount, 0);

  return {
    segments,
    route,
    estMinutes: estimateMinutes(route.totalM, houseCount),
  };
}

export function loadDistrict(districtId: number) {
  return db.select().from(district).where(eq(district.id, districtId)).get();
}
