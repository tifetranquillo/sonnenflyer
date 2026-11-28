import { haversineM, projectOnLine, type LngLat } from "@/lib/geo";
import { TUNING } from "@/lib/scoring";

export type DetectionTarget = {
  id: number;
  geometry: LngLat[];
  lengthM: number;
};

export type Detection = {
  segmentId: number;
  coveredPct: number;
  status: "open" | "partial" | "done";
};

/** Rasterweite des Suchindex — etwas größer als der Trefferradius. */
const CELL_M = 40;
/** Länge eines Abdeckungs-Fachs. Darüber wird ein Abschnitt zu grob bewertet. */
const BIN_M = 20;
const MIN_BINS = 3;
const MAX_BINS = 40;

/**
 * Welche Abschnitte der aufgezeichnete Track abgedeckt hat.
 *
 * Statt Punkte zu zählen wird die Segmentlänge in Fächer geteilt und geprüft,
 * welche davon getroffen wurden. Sonst würde eine Minute Stehenbleiben an
 * einer Haustür eine ganze Straße als erledigt melden.
 */
export function detectCoverage(
  track: LngLat[],
  segments: DetectionTarget[],
): Detection[] {
  if (track.length === 0 || segments.length === 0) return [];

  const index = buildIndex(segments);
  const byId = new Map(segments.map((s) => [s.id, s]));
  const hits = new Map<number, Set<number>>();

  for (const point of track) {
    for (const id of candidatesAt(index, point)) {
      const target = byId.get(id);
      if (!target || target.geometry.length < 2) continue;

      const { fraction, distanceM } = projectOnLine(point, target.geometry);
      if (distanceM > TUNING.gpsMatchRadiusM) continue;

      const bins = binCount(target.lengthM);
      const bin = Math.min(bins - 1, Math.max(0, Math.floor(fraction * bins)));
      const set = hits.get(id) ?? new Set<number>();
      set.add(bin);
      hits.set(id, set);
    }
  }

  const detections: Detection[] = [];
  for (const [id, set] of hits) {
    const target = byId.get(id)!;
    const coveredPct = Math.round((set.size / binCount(target.lengthM)) * 100);
    if (coveredPct < TUNING.gpsPartialPct) continue;
    detections.push({
      segmentId: id,
      coveredPct: Math.min(100, coveredPct),
      status: coveredPct >= TUNING.gpsDonePct ? "done" : "partial",
    });
  }

  return detections.sort((a, b) => b.coveredPct - a.coveredPct);
}

function binCount(lengthM: number): number {
  return Math.min(MAX_BINS, Math.max(MIN_BINS, Math.round(lengthM / BIN_M)));
}

type Index = { cell: number; cells: Map<string, number[]> };

/**
 * Abschnitte in ein Raster einsortieren, entlang der Linie abgetastet. Nur
 * die Stützpunkte zu indexieren würde lange gerade Stücke verfehlen.
 */
function buildIndex(segments: DetectionTarget[]): Index {
  const cell = CELL_M / 111_320;
  const cells = new Map<string, number[]>();

  const put = (p: LngLat, id: number) => {
    const key = `${Math.round(p[0] / cell)}:${Math.round(p[1] / cell)}`;
    const list = cells.get(key);
    if (list) {
      if (list[list.length - 1] !== id) list.push(id);
    } else {
      cells.set(key, [id]);
    }
  };

  for (const s of segments) {
    for (let i = 0; i < s.geometry.length; i++) {
      put(s.geometry[i], s.id);
      if (i === 0) continue;

      const a = s.geometry[i - 1];
      const b = s.geometry[i];
      const steps = Math.floor(haversineM(a, b) / (CELL_M / 2));
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        put([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], s.id);
      }
    }
  }

  return { cell, cells };
}

function candidatesAt(index: Index, p: LngLat): number[] {
  const cx = Math.round(p[0] / index.cell);
  const cy = Math.round(p[1] / index.cell);
  const found = new Set<number>();
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (const id of index.cells.get(`${cx + dx}:${cy + dy}`) ?? []) found.add(id);
    }
  }
  return [...found];
}

export type RawPoint = {
  lng: number;
  lat: number;
  accuracy?: number;
  /** Messzeitpunkt in epoch ms. Ohne ihn ist kein Doppel-Schutz möglich. */
  t?: number;
};

/**
 * Punkte an den gespeicherten Track anhängen. Zu ungenaue Messungen und
 * Stillstand fliegen heraus, damit der Track nicht zuwuchert.
 *
 * `lastAt` ist der Zeitstempel des letzten übernommenen Punkts: alles, was
 * nicht neuer ist, wurde schon verbucht. Dadurch darf die Offline-Queue ein
 * Paket wiederholen, dessen Antwort unterwegs verloren ging.
 */
export function appendTrack(
  track: LngLat[],
  points: RawPoint[],
  lastAt: number | null = null,
) {
  const result = [...track];
  let added = 0;
  let newest = lastAt;

  for (const p of points) {
    if (!Number.isFinite(p.lng) || !Number.isFinite(p.lat)) continue;
    if ((p.accuracy ?? 0) > TUNING.gpsMaxAccuracyM) continue;
    if (p.t !== undefined && newest !== null && p.t <= newest) continue;
    // Auch verworfene Punkte gelten als verbucht, sonst kämen sie wieder.
    if (p.t !== undefined && (newest === null || p.t > newest)) newest = p.t;

    const next: LngLat = [round6(p.lng), round6(p.lat)];
    const last = result[result.length - 1];
    if (last && haversineM(last, next) < TUNING.gpsMinStepM) continue;

    result.push(next);
    added++;
  }

  return {
    track: result,
    added,
    distanceM: Math.round(trackLength(result)),
    lastAt: newest,
  };
}

function trackLength(track: LngLat[]): number {
  let total = 0;
  for (let i = 1; i < track.length; i++) {
    const d = haversineM(track[i - 1], track[i]);
    // Sprünge durch GPS-Ausreißer nicht als Strecke zählen.
    if (d < 120) total += d;
  }
  return total;
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
