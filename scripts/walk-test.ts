/**
 * Durchspielt einen kompletten Lauf gegen die laufende App: Revier holen,
 * Lauf starten, der geplanten Route entlang GPS-Punkte senden, Erkennung
 * prüfen, abschließen und gegenprüfen, was in der Datenbank steht.
 *
 *   npx tsx scripts/walk-test.ts            gegen http://localhost:3101
 *   npx tsx scripts/walk-test.ts 3100
 */
import { haversineM, type LngLat } from "@/lib/geo";

const PORT = process.argv[2] ?? "3101";
const BASE = `http://localhost:${PORT}`;

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`${init?.method ?? "GET"} ${path} → ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

/** Punkte im Abstand von 10 m entlang der Route, wie beim Gehen. */
function walkAlong(line: LngLat[], stepM: number, until: number): LngLat[] {
  const points: LngLat[] = [];
  let carry = 0;

  for (let i = 1; i < line.length && points.length < until; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const d = haversineM(a, b);
    for (let travelled = stepM - carry; travelled < d; travelled += stepM) {
      const t = travelled / d;
      points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      if (points.length >= until) break;
    }
    carry = (carry + d) % stepM;
  }

  return points;
}

/** Streuung wie ein echtes Handy-GPS: ein paar Meter Rauschen. */
function jitter(p: LngLat, metres: number): LngLat {
  return [
    p[0] + ((Math.random() - 0.5) * metres) / 68_600,
    p[1] + ((Math.random() - 0.5) * metres) / 111_320,
  ];
}

type DistrictList = {
  districts: { id: number; name: string; houseCount: number; coveragePct: number }[];
};
type Detail = {
  id: number;
  name: string;
  segmentCount: number;
  route: { coordinates: LngLat[]; totalM: number };
  segments: { id: number; name: string; status: string }[];
};
type Walk = {
  id: number;
  status: string;
  distanceM: number;
  segments: { id: number; name: string; coveredPct: number; suggested: boolean; status: string }[];
  route: { coordinates: LngLat[] } | null;
  flyersCounted: number;
  flyersDistributed: number;
  durationS: number;
  existing?: boolean;
};

async function main() {
  console.log(`Prüfe ${BASE}\n`);

  const list = await api<DistrictList>("/api/districts?limit=1");
  const target = list.districts[0];
  console.log(`1. Revier: ${target.name} (${target.houseCount} Haushalte)`);

  const detail = await api<Detail>(`/api/districts/${target.id}`);
  console.log(
    `   Rundkurs ${detail.route.totalM} m über ${detail.segmentCount} Abschnitte, ` +
      `${detail.route.coordinates.length} Punkte`,
  );

  // Aufräumen, falls ein Lauf von einem früheren Durchlauf offen ist.
  const open = await api<Walk | null>("/api/walks/active");
  if (open) {
    await api(`/api/walks/${open.id}`, { method: "DELETE" });
    console.log(`   (offenen Lauf ${open.id} verworfen)`);
  }

  const walk = await api<Walk>("/api/walks", {
    method: "POST",
    body: JSON.stringify({ districtId: target.id }),
  });
  console.log(`\n2. Lauf ${walk.id} gestartet, Status ${walk.status}`);
  console.log(`   Route mitgeliefert: ${walk.route?.coordinates.length ?? 0} Punkte`);
  console.log(`   Abschnitte im Blick: ${walk.segments.length}`);

  // Zweimal Lauf gleichzeitig darf es nicht geben.
  const again = await api<Walk>("/api/walks", { method: "POST", body: JSON.stringify({}) });
  console.log(
    `   Zweiter Start liefert ${again.existing ? "den laufenden Lauf" : "FEHLER: einen neuen"} (${again.id})`,
  );

  // Die halbe Route abgehen, in Paketen wie die Offline-Queue.
  const full = walk.route!.coordinates;
  const points = walkAlong(full, 10, 400);
  console.log(`\n3. ${points.length} GPS-Punkte entlang der Route (10 m Schritt, 6 m Rauschen)`);

  const t0 = Date.now() - points.length * 8000;
  for (let i = 0; i < points.length; i += 100) {
    const batch = points.slice(i, i + 100).map((p, k) => ({
      lng: jitter(p, 6)[0],
      lat: jitter(p, 6)[1],
      accuracy: 8 + Math.random() * 10,
      t: t0 + (i + k) * 8000,
    }));
    const last = await api<{ added: number; distanceM: number; detections: unknown[] }>(
      `/api/walks/${walk.id}/points`,
      {
        method: "POST",
        body: JSON.stringify({ points: batch, flyersCounted: 20 + i / 2 }),
      },
    );
    console.log(
      `   Paket ${i / 100 + 1}: ${last.added} übernommen, ${last.distanceM} m, ` +
        `${last.detections.length} Abschnitte erkannt`,
    );
  }

  // Dasselbe Paket erneut — die Queue darf doppelt senden.
  const repeat = await api<{ added: number; detections: unknown[] }>(
    `/api/walks/${walk.id}/points`,
    {
      method: "POST",
      body: JSON.stringify({
        points: points
          .slice(0, 100)
          .map((p, k) => ({ lng: p[0], lat: p[1], accuracy: 9, t: t0 + k * 8000 })),
      }),
    },
  );
  console.log(
    `   Wiederholtes Paket: ${repeat.added} neue Punkte (erwartet: wenige), ` +
      `${repeat.detections.length} Abschnitte`,
  );

  // Zu ungenaue Punkte müssen fliegen.
  const sloppy = await api<{ added: number }>(`/api/walks/${walk.id}/points`, {
    method: "POST",
    body: JSON.stringify({
      points: [{ lng: full[0][0], lat: full[0][1], accuracy: 95 }],
    }),
  });
  console.log(`   Punkt mit ±95 m: ${sloppy.added} übernommen (erwartet: 0)`);

  const before = await api<Walk>(`/api/walks/${walk.id}`);
  const detected = before.segments.filter((s) => s.coveredPct > 0);
  console.log(`\n4. Erkennung: ${detected.length} von ${before.segments.length} Abschnitten`);
  for (const s of detected.slice(0, 8)) {
    console.log(
      `   ${String(s.coveredPct).padStart(3)} %  ${s.suggested ? "erledigt " : "teilweise"}  ${s.name}`,
    );
  }

  const finished = await api<Walk>(`/api/walks/${walk.id}/finish`, {
    method: "POST",
    body: JSON.stringify({
      flyersDistributed: 134,
      durationS: 3720,
      weather: "bewölkt",
      note: "Testlauf",
      segments: detected.map((s) => ({ id: s.id, status: s.suggested ? "done" : "partial" })),
    }),
  });

  console.log(`\n5. Abschluss: Status ${finished.status}, ${finished.flyersDistributed} Flyer`);
  const nowDone = finished.segments.filter((s) => s.status === "done").length;
  const nowPartial = finished.segments.filter((s) => s.status === "partial").length;
  console.log(`   Abschnitte in der DB: ${nowDone} erledigt, ${nowPartial} teilweise`);

  const after = await api<DistrictList>("/api/districts?limit=60");
  const covered = after.districts.find((d) => d.id === target.id);
  console.log(`   Abdeckung des Reviers: ${covered?.coveragePct ?? "?"} %`);

  const stillActive = await api<Walk | null>("/api/walks/active");
  console.log(`   Aktiver Lauf danach: ${stillActive ? "FEHLER: " + stillActive.id : "keiner"}`);

  const history = await api<{ walks: { id: number; flyersDistributed: number }[] }>("/api/walks");
  console.log(`\n6. Historie: ${history.walks.length} Läufe, neuester mit ${history.walks[0]?.flyersDistributed} Flyern`);
}

main().catch((e) => {
  console.error("\nFEHLGESCHLAGEN:", e.message);
  process.exit(1);
});
