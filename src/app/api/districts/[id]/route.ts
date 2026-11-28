import { NextResponse } from "next/server";
import { loadDistrict, planDistrict } from "@/lib/districts/plan";
import { READ_CACHE } from "@/lib/cache";
import { WEIGHTS } from "@/lib/scoring";

/**
 * GET /api/districts/[id]
 * Revier mit Abschnitten, optimiertem Rundkurs und der nach Haushalten
 * gewichteten Score-Begründung.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const districtId = Number(id);
  if (!Number.isFinite(districtId)) {
    return NextResponse.json({ error: "id ungültig" }, { status: 400 });
  }

  const row = loadDistrict(districtId);
  if (!row) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });

  const { segments, route, estMinutes } = planDistrict(districtId);

  return NextResponse.json(
    {
      ...row,
      polygon: JSON.parse(row.polygon),
      estMinutes,
      breakdown: aggregateBreakdown(segments),
      streets: groupByStreet(segments),
      route: {
        coordinates: route.coordinates,
        totalM: route.totalM,
        repeatM: route.repeatM,
        connectorM: route.connectorM,
        transferM: route.transferM,
        parts: route.parts,
        startAt: route.startAt,
        order: route.traversals.map((t) => ({
          segmentId: t.segmentId,
          repeat: t.repeat,
          required: t.required,
        })),
      },
      segments: segments.map((s) => ({
        id: s.id,
        name: s.name,
        idx: s.idx,
        status: s.status,
        houseCount: s.houseCount,
        lengthM: s.lengthM,
        score: s.score,
      })),
    },
    { headers: { "Cache-Control": READ_CACHE } },
  );
}

/** Score-Faktoren des Reviers, gewichtet nach Haushalten je Abschnitt. */
function aggregateBreakdown(
  segments: { houseCount: number; scoreBreakdown: Record<string, number> }[],
): Record<string, number> {
  const result: Record<string, number> = {};
  const totalWeight = segments.reduce((n, s) => n + Math.max(1, s.houseCount), 0);
  if (totalWeight === 0) return result;

  for (const factor of Object.keys(WEIGHTS)) {
    let sum = 0;
    for (const s of segments) {
      sum += (s.scoreBreakdown[factor] ?? 0) * Math.max(1, s.houseCount);
    }
    result[factor] = sum / totalWeight;
  }
  return result;
}

function groupByStreet(
  segments: { name: string; houseCount: number; lengthM: number; status: string }[],
) {
  const byName = new Map<
    string,
    { name: string; segments: number; houseCount: number; lengthM: number; doneCount: number }
  >();

  for (const s of segments) {
    const entry =
      byName.get(s.name) ??
      { name: s.name, segments: 0, houseCount: 0, lengthM: 0, doneCount: 0 };
    entry.segments++;
    entry.houseCount += s.houseCount;
    entry.lengthM += s.lengthM;
    if (s.status === "done" || s.status === "blocked") entry.doneCount++;
    byName.set(s.name, entry);
  }

  return [...byName.values()].sort((a, b) => b.houseCount - a.houseCount);
}
