"use client";

import { useEffect, useState } from "react";
import { formatDistance } from "@/components/map/SegmentSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import { AREA } from "@/lib/config";
import { haptic } from "@/lib/motion";
import type { WalkReport } from "@/lib/reports/detail";
import { formatDateTime, formatHours, formatTime } from "@/lib/time";
import { ReportMap } from "./ReportMap";

export function WalkReportView({ walkId }: { walkId: number }) {
  const [report, setReport] = useState<WalkReport | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetch(`/api/walks/${walkId}/report`)
      .then(async (r) => (r.ok ? ((await r.json()) as WalkReport) : null))
      .then((data) => {
        if (!alive) return;
        if (data) setReport(data);
        else setMissing(true);
      });
    return () => {
      alive = false;
    };
  }, [walkId]);

  const back = { label: "Berichte", href: "/berichte" };

  if (missing) {
    return (
      <Screen title="Bericht" back={back}>
        <p className="text-body vibrant-secondary px-1 py-8">
          Diesen Lauf gibt es nicht mehr.
        </p>
      </Screen>
    );
  }

  if (!report) {
    return (
      <Screen title="Bericht" subtitle="lädt …" back={back}>
        <div
          className="rounded-[var(--radius-card)]"
          style={{ height: 220, background: "var(--fill-quaternary)" }}
        />
      </Screen>
    );
  }

  return (
    <Screen
      title={report.district?.name ?? "Freier Lauf"}
      subtitle={formatDateTime(report.startedAt)}
      back={back}
    >
      <div className="space-y-3">
        <Card className="overflow-hidden">
          <ReportMap
            segments={report.segments}
            track={report.track}
            className="h-56 w-full"
          />
          <div className="flex items-center gap-4 px-3.5 py-2">
            <Legend color="var(--color-status-done)" label="komplett" />
            <Legend color="var(--color-status-partial)" label="teilweise" />
            <Legend color="#0a84ff" label="gelaufener Weg" dashed />
          </div>
        </Card>

        <Card className="p-4">
          <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
            <Figure
              value={report.flyersDistributed.toLocaleString("de-DE")}
              label="Flyer verteilt"
              accent
            />
            <Figure value={formatHours(report.durationS)} label="Dauer" />
            <Figure value={formatDistance(report.distanceM)} label="gelaufen" />
            <Figure value={report.metrics.flyersPerHour} label="Flyer pro Stunde" />
            <Figure
              value={report.metrics.houseCount.toLocaleString("de-DE")}
              label="Adressen erreicht"
            />
            <Figure
              value={`${report.metrics.segmentsDone} / ${
                report.metrics.segmentsDone + report.metrics.segmentsPartial
              }`}
              label="Abschnitte komplett"
            />
          </div>

          <div
            className="text-footnote vibrant-secondary mt-3.5 space-y-1 pt-3"
            style={{ borderTop: "1px solid var(--separator)" }}
          >
            <p>
              {formatTime(report.startedAt)} bis{" "}
              {report.endedAt ? formatTime(report.endedAt) : "—"} Uhr
              {report.pausedS > 0 ? ` · ${formatHours(report.pausedS)} Pause` : ""}
            </p>
            {report.weather && <p>Wetter: {report.weather}</p>}
            <p>Gebiet: {report.area.label}</p>
          </div>

          {report.note && (
            <p
              className="text-body mt-3 pt-3"
              style={{ borderTop: "1px solid var(--separator)" }}
            >
              {report.note}
            </p>
          )}
        </Card>

        <Card className="px-4 py-3">
          <p className="text-footnote vibrant-secondary uppercase">
            Straßen ({report.streets.length})
          </p>
          <div className="mt-1">
            {report.streets.map((s, i) => (
              <div
                key={s.name}
                className="flex items-baseline justify-between gap-3 py-2"
                style={{
                  borderBottom:
                    i === report.streets.length - 1
                      ? "none"
                      : "1px solid var(--separator)",
                }}
              >
                <div className="min-w-0">
                  <p className="text-body truncate">{s.name}</p>
                  {s.city && s.city !== AREA.city && (
                    <p className="text-caption" style={{ color: "var(--label-tertiary)" }}>
                      {s.city}
                    </p>
                  )}
                </div>
                <span className="text-footnote tabular shrink-0 vibrant-secondary">
                  {s.houseCount} Adr. · {formatDistance(s.lengthM)}
                  {s.donePct < 100 ? ` · ${s.donePct} %` : ""}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <PdfButton walkId={report.id} />
      </div>
    </Screen>
  );
}

function PdfButton({ walkId }: { walkId: number }) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const demo = process.env.NEXT_PUBLIC_DEMO_MODE === "1";

  const download = async () => {
    if (demo) {
      // Ohne Puppeteer: die Druckvorlage im Browser öffnen und dort drucken.
      window.open(`/druck/${walkId}`, "_blank", "noopener,noreferrer");
      return;
    }

    setState("busy");
    try {
      const res = await fetch(`/api/walks/${walkId}/pdf`);
      if (!res.ok) throw new Error(String(res.status));

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `SonnenFlyer-Laufbericht-${walkId}.pdf`;
      a.click();
      URL.revokeObjectURL(url);

      haptic([8, 40, 8]);
      setState("idle");
    } catch {
      setState("error");
    }
  };

  return (
    <div className="pt-1 pb-2">
      <Button
        size="lg"
        feedback
        disabled={state === "busy"}
        onClick={() => void download()}
        className="w-full"
      >
        {demo
          ? "Bericht drucken"
          : state === "busy"
            ? "PDF wird erzeugt …"
            : "Bericht als PDF"}
      </Button>
      {state === "error" && (
        <p className="text-footnote mt-2 text-center" style={{ color: "#ff453a" }}>
          Das PDF ließ sich nicht erzeugen. Läuft der Server noch?
        </p>
      )}
    </div>
  );
}

function Figure({
  value,
  label,
  accent = false,
}: {
  value: React.ReactNode;
  label: string;
  accent?: boolean;
}) {
  return (
    <div>
      <p
        className="text-title tabular"
        style={accent ? { color: "var(--color-accent)" } : undefined}
      >
        {value}
      </p>
      <p className="text-footnote vibrant-secondary">{label}</p>
    </div>
  );
}

function Legend({
  color,
  label,
  dashed = false,
}: {
  color: string;
  label: string;
  dashed?: boolean;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="h-0.5 w-5 rounded-full"
        style={
          dashed
            ? { backgroundImage: `repeating-linear-gradient(90deg, ${color} 0 4px, transparent 4px 7px)` }
            : { background: color }
        }
      />
      <span className="text-caption" style={{ color: "var(--label-secondary)" }}>
        {label}
      </span>
    </span>
  );
}
