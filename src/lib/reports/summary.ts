import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { district, segment, walk, walkSegment } from "@/lib/db/schema";

export type Totals = {
  walks: number;
  flyers: number;
  durationS: number;
  distanceM: number;
  /** Haushalte der Abschnitte, die in diesen Läufen erledigt wurden. */
  houses: number;
  /** Verteilte Flyer je Stunde reiner Laufzeit. */
  flyersPerHour: number;
};

export type TrendPoint = {
  walkId: number;
  startedAt: string;
  flyers: number;
  flyersPerHour: number;
};

export type TopDistrict = {
  id: number;
  name: string;
  city: string | null;
  walks: number;
  flyers: number;
  flyersPerHour: number;
  coveragePct: number;
};

export type Coverage = {
  housesDone: number;
  housesTotal: number;
  pct: number;
  segmentsDone: number;
  segmentsTotal: number;
  /** Abdeckung je Ring, damit der Fortschritt von innen nach außen sichtbar ist. */
  rings: { ring: number; pct: number; housesDone: number; housesTotal: number }[];
};

export type Summary = {
  ranges: { all: Totals; month: Totals; week: Totals };
  trend: TrendPoint[];
  topDistricts: TopDistrict[];
  coverage: Coverage;
  lastWalkAt: string | null;
};

/** Ein Lauf samt der Haushalte, die er erledigt hat. */
type WalkRow = {
  id: number;
  startedAt: string;
  durationS: number;
  distanceM: number;
  flyers: number;
  districtId: number | null;
  houses: number;
};

function finishedWalks(): WalkRow[] {
  const rows = db
    .select({
      id: walk.id,
      startedAt: walk.startedAt,
      durationS: walk.durationS,
      distanceM: walk.distanceM,
      flyers: walk.flyersDistributed,
      districtId: walk.districtId,
    })
    .from(walk)
    .where(eq(walk.status, "finished"))
    .orderBy(desc(walk.startedAt))
    .all();

  if (rows.length === 0) return [];

  // Haushalte je Lauf in einer Abfrage, statt je Lauf einmal nachzufragen.
  const houses = new Map<number, number>();
  const covered = db
    .select({
      walkId: walkSegment.walkId,
      coveredPct: walkSegment.coveredPct,
      houseCount: segment.houseCount,
    })
    .from(walkSegment)
    .innerJoin(segment, eq(walkSegment.segmentId, segment.id))
    .where(
      inArray(
        walkSegment.walkId,
        rows.map((r) => r.id),
      ),
    )
    .all();

  for (const c of covered) {
    // Teilweise gelaufene Abschnitte zählen halb — wie bei der Abdeckung.
    const weight = c.coveredPct >= 60 ? 1 : 0.5;
    houses.set(c.walkId, (houses.get(c.walkId) ?? 0) + c.houseCount * weight);
  }

  return rows.map((r) => ({ ...r, houses: Math.round(houses.get(r.id) ?? 0) }));
}

function totalsOf(rows: WalkRow[]): Totals {
  const durationS = rows.reduce((n, r) => n + r.durationS, 0);
  const flyers = rows.reduce((n, r) => n + r.flyers, 0);

  return {
    walks: rows.length,
    flyers,
    durationS,
    distanceM: rows.reduce((n, r) => n + r.distanceM, 0),
    houses: rows.reduce((n, r) => n + r.houses, 0),
    flyersPerHour: durationS > 0 ? Math.round((flyers / durationS) * 3600) : 0,
  };
}

export function reportSummary(): Summary {
  const rows = finishedWalks();
  const since = (days: number) =>
    new Date(Date.now() - days * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const monthStart = since(30);
  const weekStart = since(7);

  const byDistrict = new Map<number, WalkRow[]>();
  for (const r of rows) {
    if (r.districtId === null) continue;
    byDistrict.set(r.districtId, [...(byDistrict.get(r.districtId) ?? []), r]);
  }

  const districtNames =
    byDistrict.size > 0
      ? new Map(
          db
            .select({
              id: district.id,
              name: district.name,
              city: district.city,
              coveragePct: district.coveragePct,
            })
            .from(district)
            .where(inArray(district.id, [...byDistrict.keys()]))
            .all()
            .map((d) => [d.id, d]),
        )
      : new Map();

  const topDistricts: TopDistrict[] = [...byDistrict.entries()]
    .flatMap(([id, walks]) => {
      const meta = districtNames.get(id);
      if (!meta) return [];
      const t = totalsOf(walks);
      return [
        {
          id,
          name: meta.name,
          city: meta.city,
          walks: t.walks,
          flyers: t.flyers,
          flyersPerHour: t.flyersPerHour,
          coveragePct: meta.coveragePct,
        },
      ];
    })
    .sort((a, b) => b.flyersPerHour - a.flyersPerHour || b.flyers - a.flyers)
    .slice(0, 5);

  return {
    ranges: {
      all: totalsOf(rows),
      month: totalsOf(rows.filter((r) => r.startedAt >= monthStart)),
      week: totalsOf(rows.filter((r) => r.startedAt >= weekStart)),
    },
    // Älteste zuerst, damit die Kurve von links nach rechts läuft.
    trend: rows
      .slice(0, 14)
      .reverse()
      .map((r) => ({
        walkId: r.id,
        startedAt: r.startedAt,
        flyers: r.flyers,
        flyersPerHour:
          r.durationS > 0 ? Math.round((r.flyers / r.durationS) * 3600) : 0,
      })),
    topDistricts,
    coverage: coverageStats(),
    lastWalkAt: rows[0]?.startedAt ?? null,
  };
}

/** Abdeckung des gesamten Gebiets, nach Haushalten gewichtet. */
export function coverageStats(): Coverage {
  const rows = db
    .select({
      ring: district.ring,
      houseCount: segment.houseCount,
      status: segment.status,
    })
    .from(segment)
    .innerJoin(district, eq(segment.districtId, district.id))
    .all();

  const rings = new Map<number, { done: number; all: number }>();
  let housesDone = 0;
  let housesTotal = 0;
  let segmentsDone = 0;

  for (const r of rows) {
    const weight = Math.max(1, r.houseCount);
    const share =
      r.status === "done" || r.status === "blocked"
        ? 1
        : r.status === "partial"
          ? 0.5
          : 0;

    housesTotal += weight;
    housesDone += weight * share;
    if (share === 1) segmentsDone += 1;

    const t = rings.get(r.ring) ?? { done: 0, all: 0 };
    t.all += weight;
    t.done += weight * share;
    rings.set(r.ring, t);
  }

  return {
    housesDone: Math.round(housesDone),
    housesTotal,
    pct: housesTotal > 0 ? Math.round((housesDone / housesTotal) * 1000) / 10 : 0,
    segmentsDone,
    segmentsTotal: rows.length,
    rings: [...rings.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([ring, t]) => ({
        ring,
        pct: Math.round((t.done / Math.max(1, t.all)) * 1000) / 10,
        housesDone: Math.round(t.done),
        housesTotal: t.all,
      })),
  };
}

/** Kurzfassung der Lauf-Historie für die Liste. */
export function walkHistory(limit = 100) {
  const rows = db
    .select({
      id: walk.id,
      startedAt: walk.startedAt,
      endedAt: walk.endedAt,
      durationS: walk.durationS,
      distanceM: walk.distanceM,
      status: walk.status,
      flyersDistributed: walk.flyersDistributed,
      flyersCounted: walk.flyersCounted,
      note: walk.note,
      weather: walk.weather,
      districtId: walk.districtId,
      districtName: district.name,
      districtCity: district.city,
    })
    .from(walk)
    .leftJoin(district, eq(walk.districtId, district.id))
    .where(eq(walk.status, "finished"))
    .orderBy(desc(walk.startedAt))
    .limit(limit)
    .all();

  if (rows.length === 0) return [];

  const counts = new Map<number, { segments: number; houses: number }>();
  for (const c of db
    .select({
      walkId: walkSegment.walkId,
      coveredPct: walkSegment.coveredPct,
      houseCount: segment.houseCount,
    })
    .from(walkSegment)
    .innerJoin(segment, eq(walkSegment.segmentId, segment.id))
    .where(
      inArray(
        walkSegment.walkId,
        rows.map((r) => r.id),
      ),
    )
    .all()) {
    const t = counts.get(c.walkId) ?? { segments: 0, houses: 0 };
    t.segments += 1;
    t.houses += c.houseCount * (c.coveredPct >= 60 ? 1 : 0.5);
    counts.set(c.walkId, t);
  }

  return rows.map((r) => ({
    ...r,
    segmentCount: counts.get(r.id)?.segments ?? 0,
    houseCount: Math.round(counts.get(r.id)?.houses ?? 0),
    flyersPerHour:
      r.durationS > 0 ? Math.round((r.flyersDistributed / r.durationS) * 3600) : 0,
  }));
}

/** Läuft ein Lauf noch, taucht er nicht in den Berichten auf. */
export function hasFinishedWalks(): boolean {
  return (
    db
      .select({ id: walk.id })
      .from(walk)
      .where(and(eq(walk.status, "finished"), gte(walk.id, 0)))
      .limit(1)
      .get() !== undefined
  );
}
