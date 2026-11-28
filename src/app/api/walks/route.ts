import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { district, walk } from "@/lib/db/schema";
import { planDistrict } from "@/lib/districts/plan";
import { walkHistory } from "@/lib/reports/summary";
import { activeWalk, walkPayload } from "@/lib/walk/store";

/** GET /api/walks — abgeschlossene Läufe, neueste zuerst. */
export async function GET() {
  return NextResponse.json(
    { walks: walkHistory() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * POST /api/walks — Lauf beginnen. Läuft schon einer, wird dieser
 * zurückgegeben: zwei gleichzeitige Läufe gibt es nicht.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { districtId?: number };

  const running = activeWalk();
  if (running) {
    return NextResponse.json({ ...walkPayload(running.id), existing: true });
  }

  let plannedRoute: number[] = [];
  if (body.districtId !== undefined) {
    const exists = db
      .select({ id: district.id })
      .from(district)
      .where(eq(district.id, body.districtId))
      .get();
    if (!exists) {
      return NextResponse.json({ error: "Revier nicht gefunden" }, { status: 404 });
    }

    const plan = planDistrict(body.districtId);
    // Reihenfolge der Abschnitte, Doppelwege nur einmal.
    plannedRoute = [...new Set(plan.route.traversals.map((t) => t.segmentId))];
  }

  const created = db
    .insert(walk)
    .values({
      districtId: body.districtId ?? null,
      plannedRoute: JSON.stringify(plannedRoute),
    })
    .returning({ id: walk.id })
    .get();

  return NextResponse.json({ ...walkPayload(created.id), existing: false }, { status: 201 });
}
