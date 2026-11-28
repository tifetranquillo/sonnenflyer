"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Button } from "@/components/ui/Button";
import { Row } from "@/components/ui/Card";
import { FactorBars } from "@/components/ui/FactorBars";
import { Sheet } from "@/components/ui/Sheet";
import { STATUS_COLORS, STATUS_LABELS } from "@/lib/config";
import { confidenceLabel } from "@/lib/scoring";
import { SPRING, haptic } from "@/lib/motion";

export type SegmentDetail = {
  id: number;
  name: string;
  city: string | null;
  postcode: string | null;
  status: keyof typeof STATUS_LABELS;
  score: number;
  confidence: number;
  scoreBreakdown: Record<string, number>;
  houseCount: number;
  lengthM: number;
  buildingMix: Record<string, number>;
  avgBuildingAreaM2: number;
  avgLevels: number;
  distanceFromCenterM: number;
  lastVisitedAt: string | null;
  note: string | null;
  idx: number;
  street: { segmentCount: number; doneCount: number };
};

const STATUS_ORDER = ["open", "partial", "done", "blocked"] as const;

export function SegmentSheet({
  segmentId,
  onClose,
  onStatusChange,
}: {
  segmentId: number | null;
  onClose: () => void;
  onStatusChange: (id: number, status: string) => void;
}) {
  const [detail, setDetail] = useState<SegmentDetail | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (segmentId === null) return;
    let active = true;
    setDetail(null);
    void fetch(`/api/segments/${segmentId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => active && setDetail(d));
    return () => {
      active = false;
    };
  }, [segmentId]);

  const setStatus = async (status: string) => {
    if (!detail) return;
    haptic(status === "done" ? [10, 30, 14] : 8);
    setPending(true);
    // Optimistisch: die UI reagiert sofort, der Server folgt.
    setDetail({ ...detail, status: status as SegmentDetail["status"] });
    onStatusChange(detail.id, status);
    await fetch(`/api/segments/${detail.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setPending(false);
  };

  return (
    <Sheet
      open={segmentId !== null}
      onClose={onClose}
      detents={[0.4, 0.88]}
      header={
        detail && (
          <div className="px-5 pt-1 pb-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-title truncate">{detail.name}</h2>
                <p className="text-footnote vibrant-secondary mt-0.5">
                  Abschnitt {detail.idx + 1} · {detail.houseCount} Adressen ·{" "}
                  {formatDistance(detail.lengthM)}
                </p>
              </div>
              <ScoreBadge score={detail.score} />
            </div>
          </div>
        )
      }
    >
      {!detail ? (
        <div className="px-5 py-8">
          <div
            className="h-4 w-40 animate-pulse rounded-full"
            style={{ background: "var(--fill-quaternary)" }}
          />
        </div>
      ) : (
        <div className="px-5 pb-10">
          <div className="grid grid-cols-2 gap-2">
            {STATUS_ORDER.map((status) => {
              const active = detail.status === status;
              return (
                <Button
                  key={status}
                  disabled={pending}
                  variant={active ? "filled" : "tinted"}
                  onPointerDown={() => void setStatus(status)}
                  style={
                    active
                      ? { background: STATUS_COLORS[status], color: "#fff" }
                      : { background: `${STATUS_COLORS[status]}24`, color: STATUS_COLORS[status] }
                  }
                >
                  {STATUS_LABELS[status]}
                </Button>
              );
            })}
          </div>

          <div className="mt-6">
            <h3 className="text-footnote vibrant-secondary mb-1 uppercase">Warum lohnt es</h3>
            <FactorBars breakdown={detail.scoreBreakdown} />
          </div>

          <div className="mt-6">
            <h3 className="text-footnote vibrant-secondary mb-1 uppercase">Daten</h3>
            <Row label="Adressen" value={detail.houseCount} />
            <Row label="Länge" value={formatDistance(detail.lengthM)} />
            <Row
              label="Ø Dachfläche"
              value={detail.avgBuildingAreaM2 > 0 ? `${detail.avgBuildingAreaM2} m²` : "—"}
            />
            <Row
              label="Ø Etagen"
              value={detail.avgLevels > 0 ? detail.avgLevels.toFixed(1) : "—"}
            />
            <Row label="Entfernung zum Start" value={formatDistance(detail.distanceFromCenterM)} />
            <Row
              label="Datenlage"
              value={`${confidenceLabel(detail.confidence)} · ${detail.confidence}/100`}
            />
            <Row
              label="Straße insgesamt"
              value={`${detail.street.doneCount} / ${detail.street.segmentCount} erledigt`}
            />
            <Row
              label="Zuletzt besucht"
              value={detail.lastVisitedAt ? formatDate(detail.lastVisitedAt) : "noch nie"}
            />
            {detail.postcode && (
              <Row label="Ort" value={`${detail.postcode} ${detail.city ?? ""}`.trim()} />
            )}
          </div>

          {Object.keys(detail.buildingMix).length > 0 && (
            <div className="mt-6">
              <h3 className="text-footnote vibrant-secondary mb-2 uppercase">Bebauung</h3>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(detail.buildingMix)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 8)
                  .map(([type, count]) => (
                    <span
                      key={type}
                      className="text-footnote rounded-full px-2.5 py-1"
                      style={{ background: "var(--fill-quaternary)" }}
                    >
                      {BUILDING_LABELS[type] ?? type} · {count}
                    </span>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}

function ScoreBadge({ score }: { score: number }) {
  const color = score >= 70 ? "#30d158" : score >= 45 ? "#ff9f0a" : "#8e8e93";
  return (
    <motion.div
      initial={{ scale: 0.9, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={SPRING.default}
      className="shrink-0 rounded-[10px] px-2.5 py-1 text-center"
      style={{ background: `${color}24`, color }}
    >
      <div className="text-headline tabular leading-none">{score}</div>
      <div className="text-caption mt-0.5 leading-none opacity-80">Score</div>
    </motion.div>
  );
}

const BUILDING_LABELS: Record<string, string> = {
  house: "Einfamilienhaus",
  detached: "Freistehend",
  semidetached_house: "Doppelhaus",
  terrace: "Reihenhaus",
  apartments: "Mehrfamilienhaus",
  residential: "Wohnhaus",
  bungalow: "Bungalow",
  garage: "Garage",
  garages: "Garagen",
  yes: "Gebäude",
  shed: "Schuppen",
  farm: "Bauernhaus",
  commercial: "Gewerbe",
  industrial: "Industrie",
  retail: "Handel",
  roof: "Überdachung",
  carport: "Carport",
  greenhouse: "Gewächshaus",
  hut: "Hütte",
  service: "Technik",
};

export function formatDistance(metres: number): string {
  return metres >= 1000
    ? `${(metres / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} km`
    : `${Math.round(metres)} m`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}
