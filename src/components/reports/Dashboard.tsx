"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { formatDistance } from "@/components/map/SegmentSheet";
import { Card } from "@/components/ui/Card";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { RING_LABELS } from "@/lib/config";
import { SPRING } from "@/lib/motion";
import type { Summary } from "@/lib/reports/summary";
import { formatHours } from "@/lib/time";
import { Sparkline } from "./Sparkline";

type Range = "week" | "month" | "all";

const RANGE_OPTIONS: { value: Range; label: string }[] = [
  { value: "week", label: "7 Tage" },
  { value: "month", label: "30 Tage" },
  { value: "all", label: "Gesamt" },
];

export function Dashboard({ summary }: { summary: Summary }) {
  const [range, setRange] = useState<Range>("month");
  const totals = summary.ranges[range];
  const trend = summary.trend.map((t) => t.flyersPerHour);

  return (
    <div className="space-y-3">
      <div className="flex justify-center pt-1 pb-0.5">
        <SegmentedControl
          options={RANGE_OPTIONS}
          value={range}
          onChange={setRange}
          layoutId="report-range"
        />
      </div>

      <Card className="p-4">
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-footnote vibrant-secondary uppercase">Verteilte Flyer</p>
            <p className="text-display tabular mt-0.5">
              {totals.flyers.toLocaleString("de-DE")}
            </p>
            <p className="text-footnote vibrant-secondary mt-0.5">
              {totals.walks === 0
                ? "noch kein Lauf in diesem Zeitraum"
                : `${totals.walks} ${totals.walks === 1 ? "Lauf" : "Läufe"} · ${formatHours(
                    totals.durationS,
                  )} · ${formatDistance(totals.distanceM)}`}
            </p>
          </div>
          {trend.length > 1 && (
            <div className="shrink-0 text-right">
              <Sparkline values={trend} width={116} height={38} />
              <p className="text-caption vibrant-secondary mt-0.5">Flyer/h im Verlauf</p>
            </div>
          )}
        </div>

        <div
          className="mt-3.5 grid grid-cols-3 gap-2 pt-3.5"
          style={{ borderTop: "1px solid var(--separator)" }}
        >
          <Metric label="Flyer/h" value={totals.flyersPerHour} />
          <Metric label="Adressen" value={totals.houses.toLocaleString("de-DE")} />
          <Metric
            label="Ø je Lauf"
            value={
              totals.walks > 0 ? Math.round(totals.flyers / totals.walks) : 0
            }
          />
        </div>
      </Card>

      <CoverageCard coverage={summary.coverage} />

      {summary.topDistricts.length > 0 && (
        <Card className="px-4 py-3">
          <p className="text-footnote vibrant-secondary uppercase">
            Beste Reviere nach Flyer/h
          </p>
          <div className="mt-1.5">
            {summary.topDistricts.map((d, i) => (
              <div
                key={d.id}
                className="flex items-baseline justify-between gap-3 py-1.5"
                style={{
                  borderBottom:
                    i === summary.topDistricts.length - 1
                      ? "none"
                      : "1px solid var(--separator)",
                }}
              >
                <span className="text-body min-w-0 truncate">{d.name}</span>
                <span className="text-footnote tabular shrink-0 vibrant-secondary">
                  {d.flyersPerHour} Flyer/h · {d.flyers} Flyer
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-title tabular">{value}</p>
      <p className="text-caption vibrant-secondary">{label}</p>
    </div>
  );
}

function CoverageCard({ coverage }: { coverage: Summary["coverage"] }) {
  return (
    <Card className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-footnote vibrant-secondary uppercase">Abdeckung</p>
        <p className="text-footnote tabular vibrant-secondary">
          {coverage.housesDone.toLocaleString("de-DE")} von{" "}
          {coverage.housesTotal.toLocaleString("de-DE")} Adressen
        </p>
      </div>

      <div className="mt-2 space-y-1.5">
        {coverage.rings.map((r) => (
          <div key={r.ring} className="flex items-center gap-2.5">
            <span
              className="text-caption tabular w-14 shrink-0"
              style={{ color: "var(--label-secondary)" }}
            >
              {RING_LABELS[r.ring]}
            </span>
            <div
              className="h-1.5 flex-1 overflow-hidden rounded-full"
              style={{ background: "var(--fill-quaternary)" }}
            >
              <motion.div
                className="h-full rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${Math.max(r.pct, r.pct > 0 ? 2 : 0)}%` }}
                transition={SPRING.default}
                style={{ background: "var(--color-status-done)" }}
              />
            </div>
            <span
              className="text-caption tabular w-9 shrink-0 text-right"
              style={{ color: "var(--label-tertiary)" }}
            >
              {r.pct.toLocaleString("de-DE", { maximumFractionDigits: 1 })} %
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
