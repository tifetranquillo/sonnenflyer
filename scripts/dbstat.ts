/**
 * Kurzer Zustandsbericht der Datenbank. Dient der Kontrolle, dass ein
 * Neuzuschnitt der Reviere die Lauf-Historie unangetastet lässt.
 *
 *   npx tsx scripts/dbstat.ts
 */
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { district, segment, walk, walkSegment } from "@/lib/db/schema";
import { loadEnv } from "./env";

loadEnv();

const n = sql<number>`count(*)`;

console.log("Abschnitte:        ", db.select({ n }).from(segment).get()!.n);
console.log(
  "  nicht offen:     ",
  db.select({ n }).from(segment).where(sql`status <> 'open'`).get()!.n,
);
console.log(
  "  ohne Revier:     ",
  db.select({ n }).from(segment).where(sql`district_id is null`).get()!.n,
);
console.log("Reviere:           ", db.select({ n }).from(district).get()!.n);
console.log("Läufe:             ", db.select({ n }).from(walk).get()!.n);
console.log("Lauf-Abschnitte:   ", db.select({ n }).from(walkSegment).get()!.n);
