import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { district, segment, street, walk, walkSegment } from "@/lib/db/schema";
import { AREA } from "@/lib/config";
import type { LngLat } from "@/lib/geo";
import { TUNING } from "@/lib/scoring";

export type ReportSegment = {
  id: number;
  name: string;
  idx: number;
  geometry: LngLat[];
  status: string;
  coveredPct: number;
  source: string;
  houseCount: number;
  lengthM: number;
};

export type ReportStreet = {
  name: string;
  city: string | null;
  segments: number;
  houseCount: number;
  lengthM: number;
  /** Anteil der Abschnitte, die vollständig gelaufen wurden. */
  donePct: number;
};

export type WalkReport = {
  id: number;
  status: string;
  startedAt: string;
  endedAt: string | null;
  durationS: number;
  pausedS: number;
  distanceM: number;
  flyersDistributed: number;
  flyersCounted: number;
  note: string | null;
  weather: string | null;
  area: { label: string; lng: number; lat: number };
  district: {
    id: number;
    name: string;
    city: string | null;
    houseCount: number;
    routeM: number;
    estMinutes: number;
    coveragePct: number;
  } | null;
  metrics: {
    houseCount: number;
    segmentsDone: number;
    segmentsPartial: number;
    flyersPerHour: number;
    /** Minuten je 100 Haushalte — vergleichbar über Reviere hinweg. */
    minutesPerHundred: number;
    /** Anteil der verteilten Flyer an den Haushalten im Gebiet. */
    hitRatePct: number;
  };
  streets: ReportStreet[];
  segments: ReportSegment[];
  track: LngLat[];
};

/**
 * Alles, was ein Bericht über einen Lauf braucht. Anders als `walkPayload`
 * wird hier keine Route neu geplant: ein abgeschlossener Lauf ist Geschichte,
 * entscheidend ist der gelaufene Weg.
 */
export function walkReport(walkId: number): WalkReport | null {
  const row = db.select().from(walk).where(eq(walk.id, walkId)).get();
  if (!row) return null;

  const rows = db
    .select({
      id: segment.id,
      idx: segment.idx,
      geometry: segment.geometry,
      status: segment.status,
      houseCount: segment.houseCount,
      lengthM: segment.lengthM,
      coveredPct: walkSegment.coveredPct,
      source: walkSegment.source,
      name: street.name,
      city: street.city,
    })
    .from(walkSegment)
    .innerJoin(segment, eq(walkSegment.segmentId, segment.id))
    .innerJoin(street, eq(segment.streetId, street.id))
    .where(eq(walkSegment.walkId, walkId))
    .all();

  const segments: ReportSegment[] = rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      idx: r.idx,
      geometry: JSON.parse(r.geometry) as LngLat[],
      status: r.status,
      coveredPct: r.coveredPct,
      source: r.source,
      houseCount: r.houseCount,
      lengthM: r.lengthM,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "de") || a.idx - b.idx);

  const byStreet = new Map<string, ReportStreet & { done: number }>();
  for (const r of rows) {
    const entry = byStreet.get(r.name) ?? {
      name: r.name,
      city: r.city,
      segments: 0,
      houseCount: 0,
      lengthM: 0,
      donePct: 0,
      done: 0,
    };
    entry.segments += 1;
    entry.houseCount += r.houseCount;
    entry.lengthM += r.lengthM;
    if (r.coveredPct >= TUNING.gpsDonePct) entry.done += 1;
    byStreet.set(r.name, entry);
  }

  const streets: ReportStreet[] = [...byStreet.values()]
    .map(({ done, ...s }) => ({
      ...s,
      donePct: Math.round((done / Math.max(1, s.segments)) * 100),
    }))
    .sort((a, b) => b.houseCount - a.houseCount || a.name.localeCompare(b.name, "de"));

  const districtRow =
    row.districtId !== null
      ? db.select().from(district).where(eq(district.id, row.districtId)).get()
      : undefined;

  const houseCount = rows.reduce(
    (n, r) => n + r.houseCount * (r.coveredPct >= TUNING.gpsDonePct ? 1 : 0.5),
    0,
  );
  const hours = row.durationS / 3600;

  return {
    id: row.id,
    status: row.status,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    durationS: row.durationS,
    pausedS: row.pausedS,
    distanceM: row.distanceM,
    flyersDistributed: row.flyersDistributed,
    flyersCounted: row.flyersCounted,
    note: row.note,
    weather: row.weather,
    area: { label: AREA.name, lng: AREA.lng, lat: AREA.lat },
    district: districtRow
      ? {
          id: districtRow.id,
          name: districtRow.name,
          city: districtRow.city,
          houseCount: districtRow.houseCount,
          routeM: districtRow.routeM,
          estMinutes: districtRow.estMinutes,
          coveragePct: districtRow.coveragePct,
        }
      : null,
    metrics: {
      houseCount: Math.round(houseCount),
      segmentsDone: rows.filter((r) => r.coveredPct >= TUNING.gpsDonePct).length,
      segmentsPartial: rows.filter((r) => r.coveredPct < TUNING.gpsDonePct).length,
      flyersPerHour: hours > 0 ? Math.round(row.flyersDistributed / hours) : 0,
      minutesPerHundred:
        houseCount > 0 ? Math.round((row.durationS / 60 / houseCount) * 100) : 0,
      hitRatePct:
        houseCount > 0
          ? Math.round((row.flyersDistributed / houseCount) * 100)
          : 0,
    },
    streets,
    segments,
    track: JSON.parse(row.track) as LngLat[],
  };
}
