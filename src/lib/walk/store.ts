import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/lib/db";
import { district, segment, street, walk, walkSegment } from "@/lib/db/schema";
import {
  loadDistrictSegments,
  planDistrict,
  type DistrictSegment,
} from "@/lib/districts/plan";
import { bbox, type LngLat } from "@/lib/geo";
import { TUNING } from "@/lib/scoring";
import { detectCoverage, type Detection } from "./detect";

export function activeWalk() {
  return db.select().from(walk).where(eq(walk.status, "active")).get();
}

export function loadWalk(id: number) {
  return db.select().from(walk).where(eq(walk.id, id)).get();
}

/**
 * Abschnitte, gegen die die GPS-Erkennung läuft: bei einem Revier-Lauf dessen
 * Abschnitte, bei einem freien Lauf alles entlang des Tracks.
 */
export function candidateSegments(
  districtId: number | null,
  track: LngLat[],
): DistrictSegment[] {
  if (districtId !== null) return loadDistrictSegments(districtId);
  if (track.length === 0) return [];

  // Rund 150 m Puffer um den Track, in Grad umgerechnet.
  const pad = 150 / 111_320;
  const b = bbox(track);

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

/**
 * Erkennung aus dem gesamten Track neu rechnen und als `walk_segment`
 * festhalten. Neu rechnen statt fortschreiben hält das Ergebnis idempotent —
 * nachgelieferte Punkte aus der Offline-Queue ändern nichts an der Logik.
 */
export function recomputeDetections(walkId: number): Detection[] {
  const row = loadWalk(walkId);
  if (!row) return [];

  const track = JSON.parse(row.track) as LngLat[];
  const segments = candidateSegments(row.districtId, track);
  const detections = detectCoverage(track, segments);

  const manual = db
    .select({ segmentId: walkSegment.segmentId })
    .from(walkSegment)
    .where(and(eq(walkSegment.walkId, walkId), eq(walkSegment.source, "manual")))
    .all()
    .map((r) => r.segmentId);

  db.transaction((tx) => {
    // Nur die automatische Erkennung ersetzen; Hand-Korrekturen bleiben.
    tx.delete(walkSegment)
      .where(and(eq(walkSegment.walkId, walkId), eq(walkSegment.source, "gps")))
      .run();

    for (const d of detections) {
      if (manual.includes(d.segmentId)) continue;
      tx.insert(walkSegment)
        .values({
          walkId,
          segmentId: d.segmentId,
          source: "gps",
          coveredPct: d.coveredPct,
        })
        .onConflictDoUpdate({
          target: [walkSegment.walkId, walkSegment.segmentId],
          set: { coveredPct: d.coveredPct, source: "gps" },
        })
        .run();
    }
  });

  return detections;
}

/** Die gespeicherte Erkennung, ohne neu zu rechnen. */
export function storedDetections(walkId: number): Detection[] {
  return db
    .select({
      segmentId: walkSegment.segmentId,
      coveredPct: walkSegment.coveredPct,
    })
    .from(walkSegment)
    .where(eq(walkSegment.walkId, walkId))
    .all()
    .map((r) => ({
      segmentId: r.segmentId,
      coveredPct: r.coveredPct,
      status:
        r.coveredPct >= TUNING.gpsDonePct ? ("done" as const) : ("partial" as const),
    }));
}

export type WalkSegmentView = {
  id: number;
  name: string;
  idx: number;
  status: string;
  houseCount: number;
  lengthM: number;
  /** Abdeckung laut GPS, 0 wenn nicht erkannt. */
  coveredPct: number;
  source: string | null;
  /** Soll am Ende als erledigt gespeichert werden. */
  suggested: boolean;
};

export function walkPayload(walkId: number) {
  const row = loadWalk(walkId);
  if (!row) return null;

  const track = JSON.parse(row.track) as LngLat[];
  const segments = candidateSegments(row.districtId, track);

  const covered = new Map(
    db
      .select({
        segmentId: walkSegment.segmentId,
        coveredPct: walkSegment.coveredPct,
        source: walkSegment.source,
      })
      .from(walkSegment)
      .where(eq(walkSegment.walkId, walkId))
      .all()
      .map((r) => [r.segmentId, r]),
  );

  const districtRow =
    row.districtId !== null
      ? db.select().from(district).where(eq(district.id, row.districtId)).get()
      : undefined;

  const plannedRoute = JSON.parse(row.plannedRoute) as number[];
  // Immer vom Gebietsmittelpunkt aus planen: gleiche Eingabe, gleiche Route.
  // Würde der aktuelle Standort als Einstieg dienen, änderte der Rundkurs
  // mitten im Lauf seine Form.
  const route = row.districtId !== null ? planDistrict(row.districtId).route : null;

  const view: WalkSegmentView[] = segments
    .filter((s) => row.districtId !== null || covered.has(s.id))
    .map((s) => {
      const hit = covered.get(s.id);
      return {
        id: s.id,
        name: s.name,
        idx: s.idx,
        status: s.status,
        houseCount: s.houseCount,
        lengthM: s.lengthM,
        coveredPct: hit?.coveredPct ?? 0,
        source: hit?.source ?? null,
        suggested: (hit?.coveredPct ?? 0) >= TUNING.gpsDonePct,
      };
    })
    .sort((a, b) => b.coveredPct - a.coveredPct || a.name.localeCompare(b.name));

  return {
    id: row.id,
    status: row.status,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    pausedS: row.pausedS,
    durationS: row.durationS,
    distanceM: row.distanceM,
    flyersCounted: row.flyersCounted,
    flyersDistributed: row.flyersDistributed,
    note: row.note,
    weather: row.weather,
    track,
    plannedRoute,
    district: districtRow
      ? {
          id: districtRow.id,
          name: districtRow.name,
          houseCount: districtRow.houseCount,
          estMinutes: districtRow.estMinutes,
          coveragePct: districtRow.coveragePct,
        }
      : null,
    route: route ? { coordinates: route.coordinates, totalM: route.totalM } : null,
    segments: view,
  };
}
