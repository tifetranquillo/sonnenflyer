import { NextResponse } from "next/server";
import { walkReport } from "@/lib/reports/detail";

/** GET /api/walks/[id]/report — alles für Detailansicht und PDF. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const report = walkReport(Number(id));
  if (!report) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });

  return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
}
