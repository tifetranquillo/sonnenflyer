/**
 * Kennzahlen der importierten Daten — hilft beim Beurteilen von Scoring und
 * Abschnitts-Granularität.
 *
 *   npx tsx scripts/stats.ts
 */
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

const rows = <T>(query: ReturnType<typeof sql>) => db.all(query) as T[];
const one = <T>(query: ReturnType<typeof sql>) => db.get(query) as T;

const pad = (v: unknown, n: number) => String(v).padStart(n);

const withHouses = one<{ n: number; avgH: number; avgLen: number; sumH: number }>(sql`
  SELECT COUNT(*) AS n, ROUND(AVG(house_count), 1) AS avgH,
         ROUND(AVG(length_m)) AS avgLen, SUM(house_count) AS sumH
  FROM segment WHERE house_count > 0`);

const median = (column: "house_count" | "length_m") =>
  one<{ v: number }>(sql`
    SELECT ${sql.raw(column)} AS v FROM segment WHERE house_count > 0
    ORDER BY ${sql.raw(column)}
    LIMIT 1 OFFSET (SELECT COUNT(*) / 2 FROM segment WHERE house_count > 0)`).v;

console.log("Abschnitte mit Haushalten");
console.log(`  Anzahl            ${pad(withHouses.n.toLocaleString("de-DE"), 8)}`);
console.log(`  Haushalte gesamt  ${pad(withHouses.sumH.toLocaleString("de-DE"), 8)}`);
console.log(`  Ø Haushalte       ${pad(withHouses.avgH, 8)}`);
console.log(`  Median Haushalte  ${pad(median("house_count"), 8)}`);
console.log(`  Ø Länge           ${pad(withHouses.avgLen + " m", 8)}`);
console.log(`  Median Länge      ${pad(median("length_m") + " m", 8)}`);

console.log("\nVerteilung Haushalte je Abschnitt");
const buckets = rows<{ k: string; n: number }>(sql`
  SELECT CASE
    WHEN house_count = 0 THEN '0'
    WHEN house_count <= 3 THEN '1-3'
    WHEN house_count <= 7 THEN '4-7'
    WHEN house_count <= 15 THEN '8-15'
    WHEN house_count <= 30 THEN '16-30'
    ELSE '31+' END AS k,
    COUNT(*) AS n
  FROM segment GROUP BY k ORDER BY MIN(house_count)`);
for (const b of buckets) console.log(`  ${b.k.padEnd(8)}${pad(b.n.toLocaleString("de-DE"), 8)}`);

console.log("\nScore-Verteilung (nur Abschnitte mit Haushalten)");
const scores = rows<{ k: string; n: number }>(sql`
  SELECT CASE
    WHEN score < 20 THEN '  0-19'
    WHEN score < 40 THEN ' 20-39'
    WHEN score < 60 THEN ' 40-59'
    WHEN score < 80 THEN ' 60-79'
    ELSE '80-100' END AS k,
    COUNT(*) AS n
  FROM segment WHERE house_count > 0 GROUP BY k ORDER BY MIN(score)`);
for (const s of scores) console.log(`  ${s.k}${pad(s.n.toLocaleString("de-DE"), 8)}`);

console.log("\nStraßen mit den meisten Abschnitten");
const streets = rows<{ name: string; city: string; n: number; h: number }>(sql`
  SELECT s.name AS name, s.city AS city, COUNT(*) AS n, SUM(g.house_count) AS h
  FROM segment g JOIN street s ON s.id = g.street_id
  GROUP BY s.id ORDER BY n DESC LIMIT 8`);
for (const s of streets) {
  console.log(`  ${pad(s.n, 3)} Abschn. ${pad(s.h, 5)} HH   ${s.name}${s.city ? ", " + s.city : ""}`);
}

console.log("\nReviere");
const districts = one<{ n: number; avgH: number; avgMin: number; avgSeg: number }>(sql`
  SELECT COUNT(*) AS n, ROUND(AVG(house_count)) AS avgH,
         ROUND(AVG(est_minutes)) AS avgMin, ROUND(AVG(segment_count), 1) AS avgSeg
  FROM district`);
console.log(`  Anzahl            ${pad(districts.n, 8)}`);
console.log(`  Ø Haushalte       ${pad(districts.avgH, 8)}`);
console.log(`  Ø Abschnitte      ${pad(districts.avgSeg, 8)}`);
console.log(`  Ø Dauer           ${pad(districts.avgMin + " min", 8)}`);
