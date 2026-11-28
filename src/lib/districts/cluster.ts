import { centroid, convexHull, haversineM, type LngLat } from "@/lib/geo";
import { estimateMinutes, TUNING } from "@/lib/scoring";

export type ClusterableSegment = {
  id: number;
  name: string;
  city: string | null;
  geometry: LngLat[];
  center: LngLat;
  lengthM: number;
  houseCount: number;
  score: number;
  confidence: number;
  distanceFromCenterM: number;
  ring: number;
};

export type Cluster = {
  name: string;
  city: string | null;
  /** Die weiteren Straßen im Revier, nach Haushalten sortiert. */
  streets: string[];
  center: LngLat;
  polygon: LngLat[];
  ring: number;
  distanceFromCenterM: number;
  segmentIds: number[];
  segmentCount: number;
  houseCount: number;
  lengthM: number;
  score: number;
  confidence: number;
  estMinutes: number;
};

/**
 * Baut Reviere aus benachbarten Segmenten. Startpunkt ist jeweils das beste
 * noch freie Segment; von dort wächst das Revier entlang der Nachbarschaft,
 * bis die Zielgröße an Haushalten erreicht ist.
 */
export function clusterSegments(segments: ClusterableSegment[]): Cluster[] {
  const relevant = segments.filter((s) => s.houseCount > 0);
  const neighbours = buildNeighbourMap(relevant);
  const assigned = new Set<number>();
  const byId = new Map(relevant.map((s) => [s.id, s]));

  const queue = [...relevant].sort((a, b) => b.score - a.score);
  const clusters: Cluster[] = [];

  for (const seed of queue) {
    if (assigned.has(seed.id)) continue;

    const members: ClusterableSegment[] = [seed];
    assigned.add(seed.id);
    let houses = seed.houseCount;
    let length = seed.lengthM;
    const streets = new Set<string>([seed.name]);
    let sumLng = seed.center[0];
    let sumLat = seed.center[1];

    const frontier = new Set<number>(neighbours.get(seed.id) ?? []);

    while (walkMinutes(length, houses) < TUNING.districtTargetMinutes && frontier.size > 0) {
      const centre: LngLat = [sumLng / members.length, sumLat / members.length];

      let best: ClusterableSegment | null = null;
      let bestRank = Infinity;

      for (const id of frontier) {
        if (assigned.has(id)) continue;
        const candidate = byId.get(id);
        if (!candidate) continue;
        if (
          walkMinutes(length + candidate.lengthM, houses + candidate.houseCount) >
          TUNING.districtMaxMinutes
        ) {
          continue;
        }

        if (haversineM(centre, candidate.center) > TUNING.districtMaxRadiusM) continue;

        const rank = growthRank(candidate, centre, streets);
        if (rank < bestRank) {
          bestRank = rank;
          best = candidate;
        }
      }
      if (!best) break;

      members.push(best);
      assigned.add(best.id);
      houses += best.houseCount;
      length += best.lengthM;
      streets.add(best.name);
      sumLng += best.center[0];
      sumLat += best.center[1];
      frontier.delete(best.id);
      for (const id of neighbours.get(best.id) ?? []) {
        if (!assigned.has(id)) frontier.add(id);
      }
    }

    clusters.push(toCluster(members));
  }

  return mergeTooSmall(clusters, neighbours, byId);
}

/**
 * Geschätzte Laufdauer eines Reviers, bevor die Route bekannt ist. Die reine
 * Verteilstrecke wird dafür um den gemessenen Umwegfaktor gestreckt.
 */
export function walkMinutes(lengthM: number, houseCount: number): number {
  return estimateMinutes(lengthM * TUNING.routeDetourFactor, houseCount);
}

/**
 * Wonach ein Revier wächst — kleinere Werte zuerst.
 *
 * Maßgeblich ist die Kompaktheit, nicht der Score: ein Revier, das nach den
 * besten Abschnitten greift, sammelt neun Straßen mit je einem Abschnitt und
 * man läuft mehr Verbindungsweg als Verteilstrecke. Eine angefangene Straße
 * wird deshalb zuerst fertig gemacht, der Score verschiebt nur noch leicht.
 */
function growthRank(
  candidate: ClusterableSegment,
  centre: LngLat,
  streets: Set<string>,
): number {
  const distance = haversineM(centre, candidate.center);
  const sameStreet = streets.has(candidate.name) ? TUNING.sameStreetBonus : 1;
  const quality = 1 - TUNING.districtScorePull * (candidate.score / 100);
  return distance * sameStreet * quality;
}

function buildNeighbourMap(segments: ClusterableSegment[]): Map<number, number[]> {
  // Endpunkte auf ein Raster runden, damit benachbarte Abschnitte sich finden,
  // ohne jede Kombination zu prüfen.
  const cell = TUNING.districtLinkM / 111_320;
  const buckets = new Map<string, number[]>();
  const keyOf = (p: LngLat) =>
    `${Math.round(p[0] / cell)}:${Math.round(p[1] / cell)}`;

  const endpointsOf = (s: ClusterableSegment): LngLat[] => [
    s.geometry[0],
    s.geometry[s.geometry.length - 1],
  ];

  for (const s of segments) {
    for (const p of endpointsOf(s)) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const k = `${Math.round(p[0] / cell) + dx}:${Math.round(p[1] / cell) + dy}`;
          const bucket = buckets.get(k);
          if (bucket) bucket.push(s.id);
          else buckets.set(k, [s.id]);
        }
      }
    }
  }

  const byId = new Map(segments.map((s) => [s.id, s]));
  const map = new Map<number, number[]>();

  for (const s of segments) {
    const found = new Set<number>();
    for (const p of endpointsOf(s)) {
      for (const id of buckets.get(keyOf(p)) ?? []) {
        if (id === s.id) continue;
        const other = byId.get(id);
        if (!other) continue;
        const close = endpointsOf(other).some(
          (q) => haversineM(p, q) <= TUNING.districtLinkM,
        );
        if (close) found.add(id);
      }
    }
    map.set(s.id, [...found]);
  }

  return map;
}

function toCluster(members: ClusterableSegment[]): Cluster {
  const houseCount = members.reduce((n, s) => n + s.houseCount, 0);
  const lengthM = members.reduce((n, s) => n + s.lengthM, 0);
  const points = members.flatMap((s) => s.geometry);

  const weightedScore = houseCount
    ? members.reduce((n, s) => n + s.score * s.houseCount, 0) / houseCount
    : members.reduce((n, s) => n + s.score, 0) / members.length;

  const weightedConfidence = houseCount
    ? members.reduce((n, s) => n + s.confidence * s.houseCount, 0) / houseCount
    : members.reduce((n, s) => n + s.confidence, 0) / members.length;

  const streets = streetsOf(members);

  return {
    name: streets.length > 1 ? `${streets[0]} +${streets.length - 1}` : streets[0],
    city: members.find((s) => s.city)?.city ?? null,
    streets,
    center: centroid(members.map((s) => s.center)),
    polygon: convexHull(points),
    ring: Math.min(...members.map((s) => s.ring)),
    distanceFromCenterM: Math.round(
      Math.min(...members.map((s) => s.distanceFromCenterM)),
    ),
    segmentIds: members.map((s) => s.id),
    segmentCount: members.length,
    houseCount,
    lengthM,
    score: Math.round(weightedScore),
    confidence: Math.round(weightedConfidence),
    estMinutes: walkMinutes(lengthM, houseCount),
  };
}

/** Die Straßen des Reviers, die gewichtigste zuerst. */
function streetsOf(members: ClusterableSegment[]): string[] {
  const byStreet = new Map<string, number>();
  for (const s of members) {
    byStreet.set(s.name, (byStreet.get(s.name) ?? 0) + s.houseCount + 1);
  }
  return [...byStreet.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

/**
 * Winzige Rest-Reviere an das nächstgelegene Nachbar-Revier anhängen, damit
 * keine Ein-Straßen-Vorschläge entstehen.
 */
function mergeTooSmall(
  clusters: Cluster[],
  neighbours: Map<number, number[]>,
  byId: Map<number, ClusterableSegment>,
): Cluster[] {
  const clusterOf = new Map<number, number>();
  clusters.forEach((c, i) => c.segmentIds.forEach((id) => clusterOf.set(id, i)));

  const members: ClusterableSegment[][] = clusters.map((c) =>
    c.segmentIds.map((id) => byId.get(id)!).filter(Boolean),
  );
  const dead = new Set<number>();

  for (let i = 0; i < clusters.length; i++) {
    if (dead.has(i)) continue;
    if (clusters[i].estMinutes >= TUNING.districtMinMinutes) continue;

    const touching = new Map<number, number>();
    for (const id of clusters[i].segmentIds) {
      for (const n of neighbours.get(id) ?? []) {
        const target = clusterOf.get(n);
        if (target === undefined || target === i || dead.has(target)) continue;
        touching.set(target, (touching.get(target) ?? 0) + 1);
      }
    }

    const candidates = [...touching.entries()]
      .filter(
        ([t]) =>
          walkMinutes(
            clusters[t].lengthM + clusters[i].lengthM,
            clusters[t].houseCount + clusters[i].houseCount,
          ) <= TUNING.districtMaxMinutes,
      )
      .sort((a, b) => b[1] - a[1]);

    const target = candidates[0]?.[0];
    if (target === undefined) continue;

    members[target] = [...members[target], ...members[i]];
    clusters[target] = toCluster(members[target]);
    clusters[target].segmentIds.forEach((id) => clusterOf.set(id, target));
    dead.add(i);
  }

  return clusters.filter((_, i) => !dead.has(i));
}
