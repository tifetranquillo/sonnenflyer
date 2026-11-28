import { NextResponse } from "next/server";
import { reportSummary } from "@/lib/reports/summary";

/** GET /api/reports — Kennzahlen für das Dashboard. */
export async function GET() {
  return NextResponse.json(reportSummary(), {
    headers: { "Cache-Control": "no-store" },
  });
}
