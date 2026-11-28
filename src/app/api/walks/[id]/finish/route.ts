import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { refreshCoverage } from "@/lib/db/coverage";
import { segment, walk, walkSegment } from "@/lib/db/schema";
import { nowIso } from "@/lib/time";
import { loadWalk, walkPayload } from "@/lib/walk/store";

const STATUSES = ["open", "partial", "done", "blocked"] as const;
type Status = (typeof STATUSES)[number];

type Body = {
  flyersDistributed?: number;
  durationS?: number;
  note?: string | null;
  weather?: string | null;
  /** Die bestätigte Abschnitts-Liste aus dem Abschluss-Formular. */
  segments?: { id: number; status: Status }[];
};

/**
 * POST /api/walks/[id]/finish
 * Beendet den Lauf und schreibt die bestätigten Abschnitte fest. Erst hier
 * wandert die GPS-Erkennung in den dauerhaften Abschnitts-Status — während
 * des Laufs bleibt sie ein Vorschlag.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const walkId = Number(id);
  const existing = loadWalk(walkId);
  if (!existing) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });

  const body = (await request.json().catch(() => ({}))) as Body;
  const confirmed = (body.segments ?? []).filter((s) => STATUSES.includes(s.status));

  const startedMs = Date.parse(existing.startedAt);
  const elapsedS = Number.isFinite(startedMs)
    ? Math.max(0, Math.round((Date.now() - startedMs) / 1000) - existing.pausedS)
    : 0;
  const durationS = Number.isFinite(body.durationS)
    ? Math.max(0, Math.round(body.durationS!))
    : elapsedS;

  const timestamp = nowIso();

  db.transaction((tx) => {
    tx.update(walk)
      .set({
        status: "finished",
        endedAt: timestamp,
        durationS,
        flyersDistributed: Math.max(
          0,
          Math.round(body.flyersDistributed ?? existing.flyersCounted),
        ),
        ...(body.note !== undefined ? { note: body.note } : {}),
        ...(body.weather !== undefined ? { weather: body.weather } : {}),
      })
      .where(eq(walk.id, walkId))
      .run();

    for (const s of confirmed) {
      tx.update(segment)
        .set({
          status: s.status,
          ...(s.status !== "open" ? { lastVisitedAt: timestamp } : {}),
        })
        .where(eq(segment.id, s.id))
        .run();

      if (s.status === "open") {
        // Abgewählt: der Abschnitt gehört nicht zu diesem Lauf.
        tx.delete(walkSegment)
          .where(and(eq(walkSegment.walkId, walkId), eq(walkSegment.segmentId, s.id)))
          .run();
        continue;
      }

      tx.insert(walkSegment)
        .values({
          walkId,
          segmentId: s.id,
          source: "manual",
          coveredPct: s.status === "done" ? 100 : 50,
          confirmed: true,
        })
        .onConflictDoUpdate({
          target: [walkSegment.walkId, walkSegment.segmentId],
          set: { confirmed: true },
        })
        .run();
    }
  });

  refreshCoverage();

  return NextResponse.json(walkPayload(walkId));
}
