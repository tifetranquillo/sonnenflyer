import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { READ_CACHE } from "@/lib/cache";
import { refreshCoverage } from "@/lib/db/coverage";
import { segment, street } from "@/lib/db/schema";

const STATUSES = ["open", "partial", "done", "blocked"] as const;
type Status = (typeof STATUSES)[number];

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const row = db
    .select({
      id: segment.id,
      name: street.name,
      city: street.city,
      postcode: street.postcode,
      status: segment.status,
      score: segment.score,
      confidence: segment.confidence,
      scoreBreakdown: segment.scoreBreakdown,
      houseCount: segment.houseCount,
      lengthM: segment.lengthM,
      buildingMix: segment.buildingMix,
      avgBuildingAreaM2: segment.avgBuildingAreaM2,
      avgLevels: segment.avgLevels,
      distanceFromCenterM: segment.distanceFromCenterM,
      lastVisitedAt: segment.lastVisitedAt,
      note: segment.note,
      districtId: segment.districtId,
      idx: segment.idx,
      streetId: segment.streetId,
    })
    .from(segment)
    .innerJoin(street, eq(segment.streetId, street.id))
    .where(eq(segment.id, Number(id)))
    .get();

  if (!row) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });

  const siblings = db
    .select({ id: segment.id, status: segment.status })
    .from(segment)
    .where(eq(segment.streetId, row.streetId))
    .all();

  return NextResponse.json(
    {
      ...row,
      scoreBreakdown: JSON.parse(row.scoreBreakdown),
      buildingMix: JSON.parse(row.buildingMix),
      street: {
        segmentCount: siblings.length,
        doneCount: siblings.filter((s) => s.status === "done").length,
      },
    },
    { headers: { "Cache-Control": READ_CACHE } },
  );
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = (await request.json()) as { status?: Status; note?: string | null };

  if (body.status && !STATUSES.includes(body.status)) {
    return NextResponse.json({ error: "Status ungültig" }, { status: 400 });
  }

  const updated = db
    .update(segment)
    .set({
      ...(body.status ? { status: body.status } : {}),
      ...(body.status && body.status !== "open"
        ? { lastVisitedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z") }
        : {}),
      ...(body.note !== undefined ? { note: body.note } : {}),
    })
    .where(eq(segment.id, Number(id)))
    .returning({ id: segment.id, status: segment.status, districtId: segment.districtId })
    .get();

  if (!updated) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });

  if (updated.districtId !== null) refreshCoverage(updated.districtId);

  return NextResponse.json(updated);
}
