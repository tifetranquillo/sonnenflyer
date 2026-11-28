/**
 * Baut die Straßen-Datenbank aus einem OpenStreetMap-Auszug auf: Abschnitte,
 * Haushalte, Bebauung, Potenzial-Scores und Reviere.
 *
 * Bestehende Lauf-Historie und Segment-Status bleiben unangetastet
 * (Matching über osm_way_id + idx).
 *
 *   npm run import:osm
 */
import { inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { segment, street, walkSegment } from "@/lib/db/schema";
import { haversineM, pointInPolygon, pointToLineM, ringOf, type LngLat } from "@/lib/geo";
import { SpatialGrid } from "@/lib/geo/grid";
import { rebuildDistricts } from "@/lib/districts/rebuild";
import { collectBuildings, collectLanduse } from "@/lib/osm/collect";
import { ensurePbf, extract } from "@/lib/osm/pbf";
import { segmentize, type RawSegment } from "@/lib/osm/segmentize";
import { bboxAround, pad } from "@/lib/osm/types";
import { buildingSolarValue, computeScore, WALKABLE_HIGHWAYS, type BuildingMix } from "@/lib/scoring";
import { loadEnv } from "./env";

/** Maximaler Abstand, in dem ein Gebäude noch einer Straße zugeordnet wird. */
const ASSIGN_RADIUS_M = 70;

const log = (msg: string) => console.log(msg);

type Aggregate = {
  addresses: Set<string>;
  buildingMix: BuildingMix;
  buildingValueSum: number;
  buildingCount: number;
  specificBuildingCount: number;
  levelsCount: number;
  roofShapeCount: number;
  areaSum: number;
  areaCount: number;
  levelsSum: number;
  city: Map<string, number>;
  postcode: Map<string, number>;
};

async function main() {
  const area = loadEnv();
  const center: LngLat = [area.lng, area.lat];
  const radius = area.radiusM;

  log(`Gebiet: ${area.name}`);
  log(`Einsatzgebiet: ${(radius / 1000).toFixed(0)} km Radius\n`);

  log("1/6  OSM-Auszug bereitstellen …");
  const file = await ensurePbf(area.pbfFile, area.pbfUrl, (m) => log(`      ${m}`));

  log("\n2/6  Auszug einlesen …");
  // Etwas Rand, damit Straßen am Gebietsrand vollständig auflösbar bleiben.
  const box = pad(bboxAround(area.lat, area.lng, radius), 1500);
  const osm = await extract(file, box, WALKABLE_HIGHWAYS, (m) => log(`      ${m}`));

  log(`      ${osm.stats.nodesInBox.toLocaleString("de-DE")} Knoten im Gebiet`);
  log(`      ${osm.streetWays.length.toLocaleString("de-DE")} benannte Straßen-Ways`);
  log(`      ${osm.buildingWays.length.toLocaleString("de-DE")} Gebäude`);
  log(`      ${osm.addressNodes.length.toLocaleString("de-DE")} Adress-Knoten`);
  log(`      ${osm.landuseWays.length.toLocaleString("de-DE")} Nutzungsflächen`);

  log("\n3/6  Abschnitte an Kreuzungen teilen …");
  const segments = segmentize(osm.streetWays, osm.highwayNodeUse);
  log(`      ${segments.length.toLocaleString("de-DE")} Abschnitte`);

  log("\n4/6  Gebäude und Adressen zuordnen …");
  const grid = new SpatialGrid<RawSegment>(0.002);
  for (const s of segments) grid.insert(s, s.box);

  const aggregates = new Map<RawSegment, Aggregate>();
  const aggregateOf = (s: RawSegment): Aggregate => {
    let agg = aggregates.get(s);
    if (!agg) {
      agg = {
        addresses: new Set(),
        buildingMix: {},
        buildingValueSum: 0,
        buildingCount: 0,
        specificBuildingCount: 0,
        levelsCount: 0,
        roofShapeCount: 0,
        areaSum: 0,
        areaCount: 0,
        levelsSum: 0,
        city: new Map(),
        postcode: new Map(),
      };
      aggregates.set(s, agg);
    }
    return agg;
  };

  const { buildings, addresses } = collectBuildings([
    ...osm.buildingWays,
    ...osm.addressNodes,
  ]);
  const landuse = collectLanduse(osm.landuseWays);

  let assignedBuildings = 0;
  for (const b of buildings) {
    const target = nearestSegment(grid, b.center, null);
    if (!target) continue;
    assignedBuildings++;
    const agg = aggregateOf(target);
    agg.buildingMix[b.type] = (agg.buildingMix[b.type] ?? 0) + 1;
    agg.buildingValueSum += buildingSolarValue(b.type, b.levels, b.areaM2);
    agg.buildingCount++;
    if (b.type !== "yes" && b.type !== "residential") agg.specificBuildingCount++;
    if (b.roofShape) agg.roofShapeCount++;
    if (b.areaM2 > 0) {
      agg.areaSum += b.areaM2;
      agg.areaCount++;
    }
    if (b.levels !== null) {
      agg.levelsSum += b.levels;
      agg.levelsCount++;
    }
  }

  let assignedAddresses = 0;
  for (const a of addresses) {
    const target = nearestSegment(grid, a.center, a.street);
    if (!target) continue;
    assignedAddresses++;
    const agg = aggregateOf(target);
    const key = a.street ?? target.name;
    for (const nr of a.housenumbers) agg.addresses.add(`${key}|${nr}`);
    if (a.city) agg.city.set(a.city, (agg.city.get(a.city) ?? 0) + 1);
    if (a.postcode) agg.postcode.set(a.postcode, (agg.postcode.get(a.postcode) ?? 0) + 1);
  }

  log(
    `      ${assignedBuildings.toLocaleString("de-DE")} von ${buildings.length.toLocaleString("de-DE")} Gebäuden zugeordnet`,
  );
  log(
    `      ${assignedAddresses.toLocaleString("de-DE")} von ${addresses.length.toLocaleString("de-DE")} Adressen zugeordnet`,
  );

  log("\n5/6  Scores berechnen …");
  const landuseGrid = new SpatialGrid<(typeof landuse)[number]>(0.01);
  for (const l of landuse) {
    const lngs = l.ring.map((p) => p[0]);
    const lats = l.ring.map((p) => p[1]);
    landuseGrid.insert(l, {
      minLng: Math.min(...lngs),
      maxLng: Math.max(...lngs),
      minLat: Math.min(...lats),
      maxLat: Math.max(...lats),
    });
  }

  const scored = segments
    .map((s) => {
      const agg = aggregates.get(s);
      const houseCount = agg?.addresses.size ?? 0;
      const buildingMix = agg?.buildingMix ?? {};
      const buildingValueSum = agg?.buildingValueSum ?? 0;
      const buildingCount = agg?.buildingCount ?? 0;
      const specificBuildingCount = agg?.specificBuildingCount ?? 0;
      const levelsCount = agg?.levelsCount ?? 0;
      const roofShapeCount = agg?.roofShapeCount ?? 0;
      const avgBuildingAreaM2 = agg?.areaCount ? Math.round(agg.areaSum / agg.areaCount) : 0;
      const avgLevels = agg?.levelsCount ? agg.levelsSum / agg.levelsCount : 0;
      const distanceFromCenterM = Math.round(haversineM(center, s.center));

      const { score, confidence, breakdown } = computeScore({
        highway: s.highway,
        lengthM: s.lengthM,
        houseCount,
        buildingValueSum,
        buildingCount,
        specificBuildingCount,
        levelsCount,
        roofShapeCount,
        avgBuildingAreaM2,
        avgLevels,
        residentialPurity: purityAt(landuseGrid, s.center),
      });

      return {
        raw: s,
        houseCount,
        buildingMix,
        avgBuildingAreaM2,
        avgLevels,
        score,
        confidence,
        breakdown,
        distanceFromCenterM,
        ring: ringOf(distanceFromCenterM),
        city: topOf(agg?.city) ?? "",
        postcode: topOf(agg?.postcode),
      };
    })
    // Der Rand aus Schritt 2 war nur zum Auflösen nötig, nicht zum Verteilen.
    .filter((s) => s.distanceFromCenterM <= radius);

  inheritPlaces(scored);

  const withHouses = scored.filter((s) => s.houseCount > 0);
  log(`      ${scored.length.toLocaleString("de-DE")} Abschnitte im Radius`);
  log(`      ${withHouses.length.toLocaleString("de-DE")} davon mit Haushalten`);
  log(
    `      ${withHouses.reduce((n, s) => n + s.houseCount, 0).toLocaleString("de-DE")} Haushalte insgesamt`,
  );
  log(
    `      Ø Score: ${Math.round(withHouses.reduce((n, s) => n + s.score, 0) / Math.max(1, withHouses.length))}`,
  );
  log(
    `      Ø Confidence: ${Math.round(withHouses.reduce((n, s) => n + s.confidence, 0) / Math.max(1, withHouses.length))} / 100`,
  );

  log("\n6/6  Schreiben und Reviere bilden …");

  const streetIds = new Map<string, number>();
  const streetAgg = new Map<
    string,
    {
      name: string;
      city: string;
      postcode: string | null;
      highway: string;
      lengthM: number;
      houseCount: number;
      score: number;
      distance: number;
    }
  >();

  for (const s of scored) {
    const key = `${s.raw.name}|${s.city}`;
    const entry = streetAgg.get(key);
    if (entry) {
      entry.lengthM += s.raw.lengthM;
      entry.houseCount += s.houseCount;
      entry.score = Math.max(entry.score, s.score);
      entry.distance = Math.min(entry.distance, s.distanceFromCenterM);
      entry.postcode ??= s.postcode ?? null;
    } else {
      streetAgg.set(key, {
        name: s.raw.name,
        city: s.city,
        postcode: s.postcode ?? null,
        highway: s.raw.highway,
        lengthM: s.raw.lengthM,
        houseCount: s.houseCount,
        score: s.score,
        distance: s.distanceFromCenterM,
      });
    }
  }

  db.transaction((tx) => {
    for (const [key, entry] of streetAgg) {
      const row = tx
        .insert(street)
        .values({
          name: entry.name,
          city: entry.city,
          postcode: entry.postcode,
          highway: entry.highway,
          lengthM: entry.lengthM,
          houseCount: entry.houseCount,
          score: entry.score,
          distanceFromCenterM: entry.distance,
          ring: ringOf(entry.distance),
        })
        .onConflictDoUpdate({
          target: [street.name, street.city],
          set: {
            postcode: entry.postcode,
            highway: entry.highway,
            lengthM: entry.lengthM,
            houseCount: entry.houseCount,
            score: entry.score,
            distanceFromCenterM: entry.distance,
            ring: ringOf(entry.distance),
          },
        })
        .returning({ id: street.id })
        .get();
      streetIds.set(key, row.id);
    }

    for (const s of scored) {
      const streetId = streetIds.get(`${s.raw.name}|${s.city}`)!;
      const values = {
        streetId,
        geometry: JSON.stringify(s.raw.geometry),
        lengthM: s.raw.lengthM,
        centerLat: s.raw.center[1],
        centerLng: s.raw.center[0],
        minLat: s.raw.box.minLat,
        minLng: s.raw.box.minLng,
        maxLat: s.raw.box.maxLat,
        maxLng: s.raw.box.maxLng,
        houseCount: s.houseCount,
        buildingMix: JSON.stringify(s.buildingMix),
        avgBuildingAreaM2: s.avgBuildingAreaM2,
        avgLevels: s.avgLevels,
        score: s.score,
        confidence: s.confidence,
        scoreBreakdown: JSON.stringify(s.breakdown),
        distanceFromCenterM: s.distanceFromCenterM,
      };

      tx.insert(segment)
        .values({ ...values, osmWayId: s.raw.osmWayId, idx: s.raw.idx })
        // status, lastVisitedAt und note bleiben bewusst unberührt
        .onConflictDoUpdate({ target: [segment.osmWayId, segment.idx], set: values })
        .run();
    }
  });

  const protectedIds = new Set(
    db.select({ id: walkSegment.segmentId }).from(walkSegment).all().map((t) => t.id),
  );
  const liveKeys = new Set(scored.map((s) => `${s.raw.osmWayId}-${s.raw.idx}`));
  const stale = db
    .select({ id: segment.id, osmWayId: segment.osmWayId, idx: segment.idx, status: segment.status })
    .from(segment)
    .all()
    .filter(
      (row) =>
        row.status === "open" &&
        !protectedIds.has(row.id) &&
        !liveKeys.has(`${row.osmWayId}-${row.idx}`),
    )
    .map((row) => row.id);

  if (stale.length > 0) {
    for (let i = 0; i < stale.length; i += 500) {
      db.delete(segment).where(inArray(segment.id, stale.slice(i, i + 500))).run();
    }
    log(`      ${stale.length} veraltete Abschnitte entfernt`);
  }

  const clusters = rebuildDistricts();

  log(`      ${clusters.length} Reviere gebildet\n`);

  const ringNames = ["0–1 km", "1–3 km", "3–7 km", "7–15 km", "über 15 km"];
  const byRing = new Map<number, { count: number; houses: number; score: number }>();
  for (const c of clusters) {
    const e = byRing.get(c.ring) ?? { count: 0, houses: 0, score: 0 };
    e.count++;
    e.houses += c.houseCount;
    e.score += c.score;
    byRing.set(c.ring, e);
  }

  log("Ring         Reviere   Haushalte   Ø Score");
  for (const [ring, e] of [...byRing.entries()].sort((a, b) => a[0] - b[0])) {
    log(
      `${(ringNames[ring] ?? String(ring)).padEnd(13)}${String(e.count).padStart(4)}${String(e.houses).padStart(12)}${String(Math.round(e.score / e.count)).padStart(10)}`,
    );
  }

  log("\nDie besten Reviere im Gebiet:");
  for (const c of [...clusters]
    .filter((c) => c.ring <= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)) {
    log(
      `  ${String(c.score).padStart(3)}  ${c.houseCount.toString().padStart(4)} Haushalte  ${(c.distanceFromCenterM / 1000).toFixed(1).padStart(4)} km  ${c.estMinutes} min  ${c.name}`,
    );
  }

  log("\nFertig.");
}

type ScoredSegment = {
  raw: RawSegment;
  city: string;
  postcode: string | undefined;
};

/**
 * Durchgangsstraßen und Ortsverbindungen tragen oft keine Adressdaten. Ohne
 * Ort entstünde ein zweiter Straßen-Eintrag mit null Haushalten neben dem
 * echten. Solche Abschnitte erben Ort und PLZ vom nächstgelegenen Abschnitt
 * derselben Straße — nächstgelegen, nicht häufigsten, damit eine
 * "Hauptstraße" in Lage nicht mit der in Horn verschmilzt.
 */
function inheritPlaces(scored: ScoredSegment[]) {
  const knownByName = new Map<string, ScoredSegment[]>();
  for (const s of scored) {
    if (!s.city) continue;
    const list = knownByName.get(s.raw.name);
    if (list) list.push(s);
    else knownByName.set(s.raw.name, [s]);
  }

  let inherited = 0;
  for (const s of scored) {
    if (s.city) continue;
    const known = knownByName.get(s.raw.name);
    if (!known) continue;

    let best: ScoredSegment | null = null;
    let bestDistance = Infinity;
    for (const candidate of known) {
      const d = haversineM(s.raw.center, candidate.raw.center);
      if (d < bestDistance) {
        bestDistance = d;
        best = candidate;
      }
    }
    if (best) {
      s.city = best.city;
      s.postcode ??= best.postcode;
      inherited++;
    }
  }

  if (inherited > 0) log(`      ${inherited} Abschnitte haben Ort und PLZ geerbt`);
}

function nearestSegment(
  grid: SpatialGrid<RawSegment>,
  point: LngLat,
  streetName: string | null,
): RawSegment | null {
  const candidates = grid.near(point, 1);
  if (candidates.length === 0) return null;

  // Ein vorhandener addr:street-Tag ist verlässlicher als die reine Distanz.
  const named = streetName
    ? candidates.filter((c) => c.name.toLowerCase() === streetName.toLowerCase())
    : [];
  const pool = named.length > 0 ? named : candidates;
  const limit = named.length > 0 ? ASSIGN_RADIUS_M * 3 : ASSIGN_RADIUS_M;

  let best: RawSegment | null = null;
  let bestDistance = Infinity;
  for (const c of pool) {
    const d = pointToLineM(point, c.geometry);
    if (d < bestDistance) {
      bestDistance = d;
      best = c;
    }
  }
  return bestDistance <= limit ? best : null;
}

function purityAt(
  grid: SpatialGrid<{ kind: string; ring: LngLat[] }>,
  point: LngLat,
): number {
  let residential = false;
  let penalised = false;

  for (const area of grid.near(point, 1)) {
    if (!pointInPolygon(point, area.ring)) continue;
    if (area.kind === "residential") residential = true;
    else penalised = true;
  }

  if (residential && !penalised) return 1;
  if (residential && penalised) return 0.6;
  if (penalised) return 0.1;
  return 0.55;
}

function topOf(counts: Map<string, number> | undefined): string | undefined {
  if (!counts || counts.size === 0) return undefined;
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

main().catch((error) => {
  console.error("\nImport fehlgeschlagen:", error);
  process.exit(1);
});
