import { RING_LABELS } from "@/lib/config";
import { RINGS } from "@/lib/geo";
import { TUNING } from "@/lib/scoring";

/** Ab dieser Abdeckung gilt ein Ring als abgearbeitet und der nächste öffnet. */
export const RING_DONE_PCT = 80;

export type RankableDistrict = {
  id: number;
  name: string;
  ring: number;
  score: number;
  confidence: number;
  coveragePct: number;
  houseCount: number;
  segmentCount: number;
  lengthM: number;
  distanceFromCenterM: number;
  estMinutes: number;
};

export type RingSummary = {
  ring: number;
  label: string;
  districtCount: number;
  houseCount: number;
  coveragePct: number;
  /** Der Ring, der aktuell dran ist. */
  active: boolean;
};

export type Ranked<T> = T & { priority: number };

/**
 * Vorschlags-Reihenfolge: Potenzial zuerst, Entfernung als Tiebreaker.
 *
 * Die Ringe waren für einen einzelnen Verteiler gedacht, der von zu Hause
 * losläuft. Ein Solar-Team fährt dagegen gezielt die besten Gebiete an —
 * ein Revier mit Score 80 lohnt auch 10 km Anfahrt. Die Ringe bleiben als
 * Filter und Abdeckungs-Übersicht erhalten.
 */
export function rankDistricts<T extends RankableDistrict>(districts: T[]) {
  const rings = summarizeRings(districts);
  const activeRing = rings.find((r) => r.active)?.ring ?? 0;

  const ranked: Ranked<T>[] = districts.map((d) => ({
    ...d,
    priority: priorityOf(d),
  }));

  ranked.sort(
    (a, b) =>
      a.priority - b.priority ||
      b.score - a.score ||
      a.distanceFromCenterM - b.distanceFromCenterM,
  );

  return { districts: ranked, rings, activeRing };
}

function priorityOf(d: RankableDistrict): number {
  if (d.coveragePct >= 100) return 2;
  // Ein Revier, das keinen halben Lauf füllt, lohnt die Anfahrt nicht —
  // auch wenn es rechnerisch gut dasteht.
  const tooSmall = d.estMinutes < TUNING.districtTargetMinutes / 3 ? 1 : 0;
  return tooSmall;
}

export function summarizeRings(districts: RankableDistrict[]): RingSummary[] {
  const byRing = new Map<number, { houses: number; covered: number; count: number }>();

  for (const d of districts) {
    const entry = byRing.get(d.ring) ?? { houses: 0, covered: 0, count: 0 };
    const weight = Math.max(1, d.houseCount);
    entry.houses += weight;
    entry.covered += (d.coveragePct / 100) * weight;
    entry.count++;
    byRing.set(d.ring, entry);
  }

  const summaries = [...byRing.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([ring, e]) => ({
      ring,
      label: RING_LABELS[ring] ?? `${Math.round(RINGS[RINGS.length - 1] / 1000)} km+`,
      districtCount: e.count,
      houseCount: e.houses,
      coveragePct: Math.round((e.covered / e.houses) * 100),
      active: false,
    }));

  const first = summaries.find((r) => r.coveragePct < RING_DONE_PCT);
  if (first) first.active = true;
  else if (summaries.length > 0) summaries[summaries.length - 1].active = true;

  return summaries;
}


