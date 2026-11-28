import { eq } from "drizzle-orm";
import { db } from ".";
import { district, segment } from "./schema";

/**
 * Rechnet die Abdeckung je Revier neu, gewichtet nach Haushalten.
 * `blocked` zählt als erledigt — dort ist nichts mehr zu holen.
 */
export function refreshCoverage(districtId?: number) {
  const rows = db
    .select({
      districtId: segment.districtId,
      houseCount: segment.houseCount,
      status: segment.status,
    })
    .from(segment)
    .all();

  const totals = new Map<number, { all: number; done: number }>();
  for (const r of rows) {
    if (r.districtId === null) continue;
    if (districtId !== undefined && r.districtId !== districtId) continue;
    const t = totals.get(r.districtId) ?? { all: 0, done: 0 };
    const weight = Math.max(1, r.houseCount);
    t.all += weight;
    if (r.status === "done" || r.status === "blocked") t.done += weight;
    else if (r.status === "partial") t.done += weight * 0.5;
    totals.set(r.districtId, t);
  }

  db.transaction((tx) => {
    for (const [id, t] of totals) {
      tx.update(district)
        .set({ coveragePct: Math.round((t.done / Math.max(1, t.all)) * 100) })
        .where(eq(district.id, id))
        .run();
    }
  });
}
