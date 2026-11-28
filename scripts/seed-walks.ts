/**
 * Erfindet abgeschlossene Läufe, damit sich Berichte und Dashboard ansehen
 * lassen, ohne wochenlang zu Fuß zu gehen.
 *
 *   $env:FLYER_DB="data/test.db"; npx tsx scripts/seed-walks.ts 6
 *
 * Schreibt bewusst nur in eine Kopie: gegen `data/sonnenflyer.db` bricht das
 * Skript ab, denn erfundene Läufe in der echten Historie wären eine Fälschung.
 */
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { refreshCoverage } from "@/lib/db/coverage";
import { district, segment, walk, walkSegment } from "@/lib/db/schema";
import { planDistrict } from "@/lib/districts/plan";
import { haversineM, type LngLat } from "@/lib/geo";
import { recomputeDetections } from "@/lib/walk/store";
import { loadEnv } from "./env";

loadEnv();

const count = Number(process.argv[2] ?? 6);

if (!process.env.FLYER_DB || process.env.FLYER_DB.includes("sonnenflyer.db")) {
  console.error(
    "Abbruch: FLYER_DB muss auf eine Kopie zeigen, etwa data/test.db.\n" +
      'Beispiel:  $env:FLYER_DB="data/test.db"; npx tsx scripts/seed-walks.ts',
  );
  process.exit(1);
}

/** Punkte im Abstand von `stepM` entlang der Linie, wie beim Gehen. */
function walkAlong(line: LngLat[], stepM: number, share: number): LngLat[] {
  const points: LngLat[] = [];
  let carry = 0;
  const stop = Math.floor(line.length * share);

  for (let i = 1; i < stop; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const d = haversineM(a, b);
    for (let travelled = stepM - carry; travelled < d; travelled += stepM) {
      const t = travelled / d;
      points.push([
        a[0] + (b[0] - a[0]) * t + (Math.random() - 0.5) / 20_000,
        a[1] + (b[1] - a[1]) * t + (Math.random() - 0.5) / 33_000,
      ]);
    }
    carry = (carry + d) % stepM;
  }

  return points.map(([lng, lat]) => [
    Math.round(lng * 1e6) / 1e6,
    Math.round(lat * 1e6) / 1e6,
  ]);
}

function trackLength(track: LngLat[]): number {
  let total = 0;
  for (let i = 1; i < track.length; i++) total += haversineM(track[i - 1], track[i]);
  return Math.round(total);
}

const WEATHER = ["sonnig", "bewölkt", "leichter Regen", "trocken, windig", "Nebel"];
const NOTES = [
  "Zwei Briefkästen mit Werbeverbot übersprungen.",
  "Neubaugebiet am Ende noch nicht bezogen.",
  null,
  "Hund im Vorgarten, Nummer 14 nicht erreicht.",
  null,
  "Nachmittags viele Leute im Garten, gute Gespräche.",
];

async function main() {
  const targets = db
    .select({ id: district.id, name: district.name, houseCount: district.houseCount })
    .from(district)
    // Die besten Reviere zuerst: die Demo soll zeigen, wofür das Werkzeug da ist.
    .orderBy(desc(district.score), district.id)
    .limit(count)
    .all();

  if (targets.length === 0) {
    console.error("Keine Reviere — erst npm run import:osm oder npm run recluster.");
    process.exit(1);
  }

  console.log(`Erfinde ${targets.length} Läufe in ${process.env.FLYER_DB}\n`);

  for (const [i, target] of targets.entries()) {
    const plan = planDistrict(target.id);
    if (plan.route.coordinates.length < 2) {
      console.log(`  ${target.name}: kein Rundkurs, übersprungen`);
      continue;
    }

    // Die ältesten Läufe zuerst, etwa alle vier Tage einer.
    const daysAgo = (targets.length - i) * 4 - 1;
    const start = new Date(Date.now() - daysAgo * 86_400_000);
    start.setHours(14, 20 + ((i * 17) % 35), 0, 0);

    // Die ersten Läufe bleiben unvollständig, später wird es gründlicher.
    const share = Math.min(1, 0.62 + i * 0.07);
    const track = walkAlong(plan.route.coordinates, 11, share);
    const distanceM = trackLength(track);
    const durationS = Math.round((distanceM / 4500) * 3600 + track.length * 14);
    const endedAt = new Date(start.getTime() + durationS * 1000);
    const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

    const created = db
      .insert(walk)
      .values({
        startedAt: iso(start),
        endedAt: iso(endedAt),
        durationS,
        pausedS: i % 3 === 0 ? 240 : 0,
        status: "active",
        track: JSON.stringify(track),
        distanceM,
        lastPointAt: endedAt.getTime(),
        districtId: target.id,
        plannedRoute: JSON.stringify([
          ...new Set(plan.route.traversals.map((t) => t.segmentId)),
        ]),
        weather: WEATHER[i % WEATHER.length],
        note: NOTES[i % NOTES.length],
      })
      .returning({ id: walk.id })
      .get();

    const detections = recomputeDetections(created.id);

    // Abschluss wie im Formular: die Erkennung wird zum Abschnitts-Status.
    const timestamp = iso(endedAt);
    const houses = db
      .select({ id: segment.id, houseCount: segment.houseCount })
      .from(segment)
      .where(eq(segment.districtId, target.id))
      .all();
    const houseById = new Map(houses.map((h) => [h.id, h.houseCount]));

    let reached = 0;
    db.transaction((tx) => {
      for (const d of detections) {
        const status = d.status === "done" ? "done" : "partial";
        reached += (houseById.get(d.segmentId) ?? 0) * (status === "done" ? 1 : 0.5);

        tx.update(segment)
          .set({ status, lastVisitedAt: timestamp })
          .where(eq(segment.id, d.segmentId))
          .run();
        tx.update(walkSegment)
          .set({ confirmed: true })
          .where(eq(walkSegment.segmentId, d.segmentId))
          .run();
      }
    });

    // Nicht jeder Haushalt bekommt einen Flyer: Werbeverbote, keine Briefkästen.
    const flyers = Math.round(reached * (0.82 + Math.random() * 0.12));

    db.update(walk)
      .set({ status: "finished", flyersCounted: flyers, flyersDistributed: flyers })
      .where(eq(walk.id, created.id))
      .run();

    console.log(
      `  Lauf ${String(created.id).padStart(2)}  ${iso(start).slice(0, 10)}  ` +
        `${String(flyers).padStart(3)} Flyer  ${String(Math.round(durationS / 60)).padStart(
          3,
        )} min  ${String(distanceM).padStart(5)} m  ` +
        `${String(detections.length).padStart(2)} Abschnitte  ${target.name}`,
    );
  }

  refreshCoverage();
  console.log("\nAbdeckung neu gerechnet. Jetzt /berichte ansehen.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
