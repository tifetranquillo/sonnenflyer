/**
 * Erzeugt aus der vollen Berlin-DB einen kleineren Demo-Snapshot für ein
 * Gebiet. Abschnitte außerhalb des Radius fliegen raus, Distanzen und Ringe
 * werden auf den neuen Mittelpunkt gerechnet, Reviere und Routen neu gebildet.
 *
 *   npx tsx scripts/make-demo-area.ts berlin-steglitz
 */
import { existsSync, rmSync } from "node:fs";
import Database from "better-sqlite3";
import { haversineM, ringOf } from "@/lib/geo";

const source = "data/sonnenflyer.db";
const target = "data/demo-source.db";

type SegmentCenter = { id: number; center_lat: number; center_lng: number };

async function main() {
  const areaId = process.argv[2] ?? "berlin-steglitz";

  // Vor dem Laden von areas.ts setzen, damit AREA auf das Demo-Gebiet zeigt.
  process.env.FLYER_DB = target;
  process.env.AREA_ID = areaId;
  process.env.NEXT_PUBLIC_AREA_ID = areaId;

  const { AREAS } = await import("@/lib/areas");
  const area = AREAS[areaId];
  if (!area) {
    console.error(`Gebiet "${areaId}" fehlt in src/lib/areas.ts.`);
    process.exit(1);
  }
  const center: [number, number] = [area.lng, area.lat];
  const radius = area.radiusM;

  if (!existsSync(source)) {
    console.error(`Quelle fehlt: ${source}`);
    process.exit(1);
  }
  if (existsSync(target)) rmSync(target);

  // Saubere Kopie ohne -wal/-shm.
  {
    const src = new Database(source);
    src.exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`);
    src.close();
  }

  const db = new Database(target);

  const segments = db
    .prepare("select id, center_lat, center_lng from segment")
    .all() as SegmentCenter[];

  const keep = segments
    .filter((s) => haversineM([s.center_lng, s.center_lat], center) <= radius)
    .map((s) => s.id);

  console.log(`Gebiet ${areaId}: ${keep.length} von ${segments.length} Abschnitten`);

  db.exec("create temp table keep(id integer primary key)");
  const insert = db.prepare("insert into temp.keep(id) values (?)");
  db.transaction((ids: number[]) => {
    for (const id of ids) insert.run(id);
  })(keep);

  db.exec("delete from walk_segment where segment_id not in (select id from temp.keep)");
  db.exec("delete from segment where id not in (select id from temp.keep)");
  db.exec("delete from street where id not in (select street_id from segment)");
  db.exec("update segment set district_id = null");
  db.exec("delete from district");
  db.exec("delete from sqlite_sequence where name = 'district'");

  // Distanzen und Ringe auf den neuen Mittelpunkt rechnen.
  const remaining = db
    .prepare("select id, center_lat, center_lng from segment")
    .all() as SegmentCenter[];
  const update = db.prepare(
    "update segment set distance_from_center_m = ? where id = ?",
  );
  db.transaction(() => {
    for (const s of remaining) {
      const d = Math.round(haversineM([s.center_lng, s.center_lat], center));
      update.run(d, s.id);
    }
  })();

  db.exec(`
    update street set distance_from_center_m = (
      select min(distance_from_center_m) from segment where segment.street_id = street.id
    )
  `);

  const streetUpdate = db.prepare("update street set ring = ? where id = ?");
  const streets = db
    .prepare("select id, distance_from_center_m from street")
    .all() as { id: number; distance_from_center_m: number }[];
  db.transaction(() => {
    for (const s of streets) streetUpdate.run(ringOf(s.distance_from_center_m), s.id);
  })();

  db.exec("drop table temp.keep");

  // Freigewordene Seiten zurückgeben, sonst bleibt die Datei so groß wie
  // die volle Berlin-DB.
  db.exec("VACUUM");
  db.close();

  // Reviere und Routen im Ziel neu bilden.
  const { rebuildDistricts } = await import("@/lib/districts/rebuild");
  const clusters = rebuildDistricts();

  {
    const vacuum = new Database(target);
    vacuum.exec("VACUUM");
    vacuum.close();
  }

  console.log(`${clusters.length} Reviere im Demo-Gebiet.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});