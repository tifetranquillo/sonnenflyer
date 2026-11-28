import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { walk } from "@/lib/db/schema";
import type { LngLat } from "@/lib/geo";
import { appendTrack, type RawPoint } from "@/lib/walk/detect";
import { loadWalk, recomputeDetections, storedDetections } from "@/lib/walk/store";

/**
 * POST /api/walks/[id]/points
 * Gepufferte GPS-Punkte anhängen. Der Aufruf ist gegen Wiederholung robust:
 * zu nahe Punkte werden verworfen und die Erkennung wird aus dem gesamten
 * Track neu gerechnet. Eine Offline-Queue darf also doppelt senden.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const walkId = Number(id);
  const existing = loadWalk(walkId);
  if (!existing) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
  if (existing.status !== "active") {
    return NextResponse.json({ error: "Lauf ist beendet" }, { status: 409 });
  }

  const body = (await request.json()) as { points?: RawPoint[]; flyersCounted?: number };
  const points = Array.isArray(body.points) ? body.points : [];

  const current = JSON.parse(existing.track) as LngLat[];
  const { track, added, distanceM, lastAt } = appendTrack(
    current,
    points,
    existing.lastPointAt,
  );

  db.update(walk)
    .set({
      track: JSON.stringify(track),
      distanceM,
      ...(lastAt !== null ? { lastPointAt: lastAt } : {}),
      ...(Number.isFinite(body.flyersCounted)
        ? { flyersCounted: Math.max(0, Math.round(body.flyersCounted!)) }
        : {}),
    })
    .where(eq(walk.id, walkId))
    .run();

  const detections = added > 0 ? recomputeDetections(walkId) : storedDetections(walkId);

  return NextResponse.json({
    added,
    points: track.length,
    distanceM,
    detections,
  });
}
