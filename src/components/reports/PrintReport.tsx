"use client";

import { useState } from "react";
import { formatDistance } from "@/components/map/SegmentSheet";
import type { WalkReport } from "@/lib/reports/detail";
import { formatDateTime, formatHours, formatTime } from "@/lib/time";
import { ReportMap } from "./ReportMap";

/**
 * A4-Bericht für den Arbeitgeber. Bewusst ohne Design-Tokens: das Blatt ist
 * immer hell und wird von Puppeteer gedruckt, nicht vom Nutzer angesehen.
 */
export function PrintReport({ report }: { report: WalkReport }) {
  const [, setReady] = useState(false);

  const title = report.district?.name ?? "Freier Lauf";
  /** Der Ort, der für den ganzen Bericht gilt — die Mehrheit der Straßen. */
  const mainCity = report.district?.city ?? report.streets[0]?.city ?? null;

  return (
    <div className="print-sheet">
      <header className="flex items-start justify-between gap-6 border-b-2 border-[#1c1c1e] pb-3">
        <div>
          <p className="text-[9pt] font-semibold tracking-[0.14em] text-[#6b6b70] uppercase">
            SonnenFlyer · Solar-Flyer-Verteilung
          </p>
          <h1 className="mt-1 text-[21pt] leading-tight font-bold">
            Laufbericht — {title}
          </h1>
          <p className="mt-0.5 text-[10pt] text-[#48484a]">
            {formatDateTime(report.startedAt)}
            {mainCity ? ` · ${mainCity}` : ""}
          </p>
        </div>
        <div className="text-right text-[9pt] text-[#6b6b70]">
          <p>Bericht Nr. {String(report.id).padStart(4, "0")}</p>
          <p>Gebiet:</p>
          <p className="font-medium text-[#1c1c1e]">{report.area.label}</p>
        </div>
      </header>

      <section className="mt-3.5 grid grid-cols-4 gap-3">
        <Kpi
          value={report.flyersDistributed.toLocaleString("de-DE")}
          label="Flyer verteilt"
          strong
        />
        <Kpi value={formatHours(report.durationS)} label="Laufzeit" />
        <Kpi value={formatDistance(report.distanceM)} label="Strecke" />
        <Kpi value={String(report.metrics.flyersPerHour)} label="Flyer pro Stunde" />
      </section>

      <section className="mt-3 grid grid-cols-4 gap-3">
        <Kpi
          value={report.metrics.houseCount.toLocaleString("de-DE")}
          label="Adressen erreicht"
          small
        />
        <Kpi
          value={`${report.metrics.segmentsDone} / ${
            report.metrics.segmentsDone + report.metrics.segmentsPartial
          }`}
          label="Abschnitte komplett"
          small
        />
        <Kpi
          value={String(report.streets.length)}
          label="Straßen bearbeitet"
          small
        />
        <Kpi
          value={`${formatTime(report.startedAt)}–${
            report.endedAt ? formatTime(report.endedAt) : "—"
          }`}
          label={report.pausedS > 0 ? `Pause ${formatHours(report.pausedS)}` : "Uhrzeit"}
          small
        />
      </section>

      <section className="mt-3.5">
        <h2 className="text-[11pt] font-semibold">Gelaufene Strecke</h2>
        <div className="mt-1.5 overflow-hidden rounded border border-[#d1d1d6]">
          <ReportMap
            segments={report.segments}
            track={report.track}
            snapshot
            interactive={false}
            className="h-[76mm] w-full"
            onReady={() => {
              setReady(true);
              (window as unknown as { __sfPrintReady?: boolean }).__sfPrintReady = true;
            }}
          />
        </div>
        <p className="mt-1 text-[8.5pt] text-[#6b6b70]">
          Grün: vollständig verteilt · Orange: teilweise · Blau gestrichelt: per GPS
          aufgezeichneter Weg · Kartendaten © MapTiler, © OpenStreetMap
        </p>
      </section>

      <section className="mt-3.5 break-inside-avoid">
        <h2 className="text-[11pt] font-semibold">
          Straßen im Detail ({report.streets.length})
        </h2>
        <table className="mt-1.5 w-full border-collapse text-[9.5pt]">
          <thead>
            <tr className="border-b border-[#1c1c1e] text-left">
              <Th>Straße</Th>
              <Th className="text-right">Adressen</Th>
              <Th className="text-right">Länge</Th>
              <Th className="text-right">Abschnitte</Th>
              <Th className="text-right">Abdeckung</Th>
            </tr>
          </thead>
          <tbody>
            {report.streets.map((s) => (
              <tr key={s.name} className="border-b border-[#e5e5ea]">
                <Td>
                  {s.name}
                  {/* Der Ort steht im Kopf — hier nur, wenn er abweicht. */}
                  {s.city && s.city !== mainCity ? (
                    <span className="text-[#6b6b70]"> · {s.city}</span>
                  ) : null}
                </Td>
                <Td className="text-right tabular">{s.houseCount}</Td>
                <Td className="text-right tabular">{formatDistance(s.lengthM)}</Td>
                <Td className="text-right tabular">{s.segments}</Td>
                <Td className="text-right tabular">{s.donePct} %</Td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-[#1c1c1e] font-semibold">
              <Td>Summe</Td>
              <Td className="text-right tabular">
                {report.streets.reduce((n, s) => n + s.houseCount, 0)}
              </Td>
              <Td className="text-right tabular">
                {formatDistance(report.streets.reduce((n, s) => n + s.lengthM, 0))}
              </Td>
              <Td className="text-right tabular">
                {report.streets.reduce((n, s) => n + s.segments, 0)}
              </Td>
              <Td className="text-right" />
            </tr>
          </tfoot>
        </table>
      </section>

      {(report.note || report.weather) && (
        <section className="mt-3.5 break-inside-avoid rounded border border-[#d1d1d6] bg-[#f7f7f9] p-3">
          <h2 className="text-[10pt] font-semibold">Anmerkungen</h2>
          {report.weather && (
            <p className="mt-0.5 text-[9.5pt]">Wetter: {report.weather}</p>
          )}
          {report.note && <p className="mt-0.5 text-[9.5pt]">{report.note}</p>}
        </section>
      )}

      {/*
        Die Fußzeile steht im Seitenrand, nicht im Fluss: als letztes Element
        im Dokument schob sie sich bei langen Berichten allein auf eine zweite
        Seite. Siehe `footerTemplate` in src/lib/reports/pdf.ts.
      */}
      <p className="mt-3 border-t border-[#d1d1d6] pt-2 text-[8.5pt] text-[#6b6b70] print:hidden">
        Im PDF steht hier die Fußzeile mit Seitenzahl.
      </p>
    </div>
  );
}

function Kpi({
  value,
  label,
  strong = false,
  small = false,
}: {
  value: string;
  label: string;
  strong?: boolean;
  small?: boolean;
}) {
  return (
    <div
      className="rounded border border-[#d1d1d6] px-3 py-2"
      style={strong ? { background: "#eef3fd", borderColor: "#b9cdf5" } : undefined}
    >
      <p
        className={`tabular font-bold ${small ? "text-[13pt]" : "text-[18pt]"} leading-none`}
        style={strong ? { color: "#1b57c4" } : undefined}
      >
        {value}
      </p>
      <p className="mt-1 text-[8.5pt] text-[#6b6b70]">{label}</p>
    </div>
  );
}

function Th({ children, className = "" }: React.ComponentProps<"th">) {
  return (
    <th className={`pb-1 text-[8.5pt] font-semibold uppercase ${className}`}>
      {children}
    </th>
  );
}

function Td({ children, className = "" }: React.ComponentProps<"td">) {
  return <td className={`py-1 align-top ${className}`}>{children}</td>;
}
