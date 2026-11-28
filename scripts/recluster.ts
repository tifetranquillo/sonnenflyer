/**
 * Reviere neu zuschneiden, ohne den OSM-Auszug anzufassen.
 *
 *   npx tsx scripts/recluster.ts
 *
 * Nützlich nach Änderungen an `TUNING.district*` in
 * `src/lib/scoring/weights.ts`. Läufe und Abschnitts-Status bleiben erhalten.
 */
import { planDistrict } from "@/lib/districts/plan";
import { rebuildDistricts } from "@/lib/districts/rebuild";
import { RING_LABELS } from "@/lib/config";
import { loadEnv } from "./env";

loadEnv();

async function main() {
  const started = Date.now();
  const clusters = rebuildDistricts();

  console.log(
    `${clusters.length} Reviere in ${((Date.now() - started) / 1000).toFixed(1)} s\n`,
  );

  const byRing = new Map<number, { count: number; houses: number; score: number }>();
  for (const c of clusters) {
    const e = byRing.get(c.ring) ?? { count: 0, houses: 0, score: 0 };
    e.count++;
    e.houses += c.houseCount;
    e.score += c.score;
    byRing.set(c.ring, e);
  }

  console.log("Ring         Reviere   Haushalte   Ø Score");
  for (const [ring, e] of [...byRing.entries()].sort((a, b) => a[0] - b[0])) {
    console.log(
      `${(RING_LABELS[ring] ?? String(ring)).padEnd(13)}${String(e.count).padStart(4)}${String(
        e.houses,
      ).padStart(12)}${String(Math.round(e.score / e.count)).padStart(10)}`,
    );
  }

  // Laufbarkeit stichprobenartig prüfen: wie viel der Strecke ist Verteilen?
  console.log("\nRundkurs-Stichprobe (die besten acht in deiner Nähe):");
  console.log("Score   HH   Verteilstr.   Rundkurs   Verteilanteil   Revier");

  const sample = [...clusters]
    .filter((c) => c.ring <= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  let shareSum = 0;
  for (const c of sample) {
    // Die Revier-Id steht nach dem Neuaufbau in der Reihenfolge der Cluster.
    const id = clusters.indexOf(c) + 1;
    const plan = planDistrict(id);
    const share = plan.route.totalM > 0 ? c.lengthM / plan.route.totalM : 0;
    shareSum += share;
    console.log(
      `${String(c.score).padStart(5)}${String(c.houseCount).padStart(5)}${(
        c.lengthM + " m"
      ).padStart(14)}${(plan.route.totalM + " m").padStart(11)}${(
        Math.round(share * 100) + " %"
      ).padStart(16)}   ${c.name}`,
    );
  }

  console.log(
    `\nØ Verteilanteil: ${Math.round((shareSum / Math.max(1, sample.length)) * 100)} % ` +
      `(darunter läuft man mehr Verbindungsweg als Verteilstrecke)`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
