import { NextResponse } from "next/server";
import { walkReport } from "@/lib/reports/detail";
import { renderWalkPdf, selfOrigin } from "@/lib/reports/pdf";
import { formatDateTime } from "@/lib/time";

export const runtime = "nodejs";
/** Der Headless-Browser braucht beim ersten Aufruf einige Sekunden. */
export const maxDuration = 120;

/** GET /api/walks/[id]/pdf — A4-Bericht für den Arbeitgeber. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const walkId = Number(id);

  // Die gehostete Demo druckt im Browser; Puppeteer läuft nur self-hosted.
  if (process.env.DEMO_MODE === "1") {
    return NextResponse.json(
      { error: "Im Demo-Modus bitte die Druckansicht im Browser öffnen." },
      { status: 501 },
    );
  }

  const report = walkReport(walkId);
  if (!report) return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });

  try {
    const pdf = await renderWalkPdf(
      `${selfOrigin(request)}/druck/${walkId}`,
      `SonnenFlyer · Laufbericht ${formatDateTime(report.startedAt)} · ` +
        "Strecke per GPS aufgezeichnet",
    );

    // Datum zuerst und nach ISO: so sortieren die Dateien im Ordner richtig.
    const name = `SonnenFlyer-Laufbericht-${report.startedAt.slice(0, 10)}-${walkId}.pdf`;

    return new NextResponse(pdf as unknown as BodyInit, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("PDF fehlgeschlagen:", error);
    return NextResponse.json(
      { error: "PDF konnte nicht erzeugt werden" },
      { status: 500 },
    );
  }
}
