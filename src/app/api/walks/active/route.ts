import { NextResponse } from "next/server";
import { activeWalk, walkPayload } from "@/lib/walk/store";

/** GET /api/walks/active — der laufende Lauf, oder `null`. */
export async function GET() {
  const running = activeWalk();
  return NextResponse.json(running ? walkPayload(running.id) : null, {
    headers: { "Cache-Control": "no-store" },
  });
}
