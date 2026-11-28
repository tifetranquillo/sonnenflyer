import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { walk } from "@/lib/db/schema";
import { nowIso } from "@/lib/time";
import { loadWalk, walkPayload } from "@/lib/walk/store";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const payload = walkPayload(Number(id));
  if (!payload) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
  return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
}

/**
 * PATCH /api/walks/[id]
 * Laufende Werte: Flyer-Zähler, Pausenzeit, Notiz. Das Beenden läuft über
 * `/api/walks/[id]/finish`, weil dort auch Abschnitte geschrieben werden.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const walkId = Number(id);
  const existing = loadWalk(walkId);
  if (!existing) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });

  const body = (await request.json()) as {
    flyersCounted?: number;
    pausedS?: number;
    note?: string | null;
    weather?: string | null;
  };

  const updated = db
    .update(walk)
    .set({
      ...(Number.isFinite(body.flyersCounted)
        ? { flyersCounted: Math.max(0, Math.round(body.flyersCounted!)) }
        : {}),
      ...(Number.isFinite(body.pausedS)
        ? { pausedS: Math.max(0, Math.round(body.pausedS!)) }
        : {}),
      ...(body.note !== undefined ? { note: body.note } : {}),
      ...(body.weather !== undefined ? { weather: body.weather } : {}),
    })
    .where(eq(walk.id, walkId))
    .returning({
      id: walk.id,
      flyersCounted: walk.flyersCounted,
      pausedS: walk.pausedS,
    })
    .get();

  return NextResponse.json(updated);
}

/** DELETE /api/walks/[id] — Lauf verwerfen, ohne Abschnitte zu verändern. */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const updated = db
    .update(walk)
    .set({ status: "discarded", endedAt: nowIso() })
    .where(eq(walk.id, Number(id)))
    .returning({ id: walk.id })
    .get();

  if (!updated) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
  return NextResponse.json(updated);
}
