import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { refreshCoverage } from "@/lib/db/coverage";
import { district, segment, street } from "@/lib/db/schema";
import { ringOf, type LngLat } from "@/lib/geo";
import { clusterSegments, type Cluster } from "./cluster";
import { planDistrict } from "./plan";

/**
 * Reviere aus den Abschnitten in der Datenbank neu bilden.
 *
 * Bewusst getrennt vom OSM-Import: die Zuschnitt-Regeln werden häufiger
 * justiert als die Straßendaten, und ein Neuzuschnitt braucht keine
 * 130-MB-Datei. Abschnitts-Status, Läufe und deren Zuordnung bleiben
 * unangetastet — nur `segment.district_id` und die Revier-Tabelle ändern sich.
 */
export function rebuildDistricts(): Cluster[] {
  const streetById = new Map(
    db
      .select({ id: street.id, name: street.name, city: street.city })
      .from(street)
      .all()
      .map((r) => [r.id, r]),
  );

  const segments = db
    .select({
      id: segment.id,
      geometry: segment.geometry,
      centerLat: segment.centerLat,
      centerLng: segment.centerLng,
      lengthM: segment.lengthM,
      houseCount: segment.houseCount,
      score: segment.score,
      confidence: segment.confidence,
      distanceFromCenterM: segment.distanceFromCenterM,
      streetId: segment.streetId,
    })
    .from(segment)
    .all();

  const clusters = clusterSegments(
    segments.map((s) => ({
      id: s.id,
      name: streetById.get(s.streetId)?.name ?? "Unbenannt",
      city: streetById.get(s.streetId)?.city ?? null,
      geometry: JSON.parse(s.geometry) as LngLat[],
      center: [s.centerLng, s.centerLat] as LngLat,
      lengthM: s.lengthM,
      houseCount: s.houseCount,
      score: s.score,
      confidence: s.confidence,
      distanceFromCenterM: s.distanceFromCenterM,
      ring: ringOf(s.distanceFromCenterM),
    })),
  );

  db.transaction((tx) => {
    tx.update(segment).set({ districtId: null }).run();
    tx.delete(district).run();
    tx.run(sql`DELETE FROM sqlite_sequence WHERE name = 'district'`);

    for (const c of clusters) {
      const row = tx
        .insert(district)
        .values({
          name: c.name,
          city: c.city,
          centerLat: c.center[1],
          centerLng: c.center[0],
          polygon: JSON.stringify([c.polygon]),
          ring: c.ring,
          distanceFromCenterM: c.distanceFromCenterM,
          segmentCount: c.segmentCount,
          houseCount: c.houseCount,
          lengthM: c.lengthM,
          score: c.score,
          confidence: c.confidence,
          estMinutes: c.estMinutes,
        })
        .returning({ id: district.id })
        .get();

      for (let i = 0; i < c.segmentIds.length; i += 500) {
        tx.update(segment)
          .set({ districtId: row.id })
          .where(inArray(segment.id, c.segmentIds.slice(i, i + 500)))
          .run();
      }
    }
  });

  refreshCoverage();
  refreshRoutes();

  return clusters;
}

/**
 * Für jedes Revier den Rundkurs rechnen und Länge und Dauer festschreiben.
 *
 * Erst die Route weiß, wie weit man wirklich läuft — die Schätzung aus der
 * Verteilstrecke lag je nach Zuschnitt um bis zu einer Stunde daneben, und
 * Liste und Detailansicht zeigten verschiedene Zahlen.
 */
export function refreshRoutes() {
  const ids = db.select({ id: district.id }).from(district).all();

  db.transaction((tx) => {
    for (const { id } of ids) {
      const plan = planDistrict(id);
      tx.update(district)
        .set({ routeM: plan.route.totalM, estMinutes: plan.estMinutes })
        .where(eq(district.id, id))
        .run();
    }
  });
}
