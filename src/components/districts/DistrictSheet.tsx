"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Row } from "@/components/ui/Card";
import { Sheet } from "@/components/ui/Sheet";
import { formatDistance } from "@/components/map/SegmentSheet";
import { FactorBars } from "@/components/ui/FactorBars";
import { MiniMap, type SkeletonLine } from "./MiniMap";
import { formatMinutes } from "./DistrictCard";
import { RING_LABELS } from "@/lib/config";
import { confidenceLabel } from "@/lib/scoring";
import type { LngLat } from "@/lib/geo";
import { haptic } from "@/lib/motion";

export type DistrictDetail = {
  id: number;
  name: string;
  city: string | null;
  ring: number;
  score: number;
  confidence: number;
  coveragePct: number;
  houseCount: number;
  segmentCount: number;
  lengthM: number;
  distanceFromCenterM: number;
  estMinutes: number;
  breakdown: Record<string, number>;
  streets: {
    name: string;
    segments: number;
    houseCount: number;
    lengthM: number;
    doneCount: number;
  }[];
  route: {
    coordinates: LngLat[];
    totalM: number;
    repeatM: number;
    connectorM: number;
    transferM: number;
    parts: number;
    startAt: LngLat | null;
  };
};

export function DistrictSheet({
  districtId,
  skeleton,
  onClose,
}: {
  districtId: number | null;
  skeleton: SkeletonLine[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState<DistrictDetail | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (districtId === null) return;
    let active = true;
    setDetail(null);
    void fetch(`/api/districts/${districtId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => active && setDetail(d));
    return () => {
      active = false;
    };
  }, [districtId]);

  const startWalk = async () => {
    if (!detail) return;
    haptic([12, 40, 16]);
    setStarting(true);
    const res = await fetch("/api/walks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ districtId: detail.id }),
    });
    setStarting(false);
    if (res.ok) router.push("/lauf");
  };

  return (
    <Sheet
      open={districtId !== null}
      onClose={onClose}
      detents={[0.5, 0.92]}
      header={
        detail && (
          <div className="flex items-center gap-3 px-5 pt-1 pb-3">
            <div
              className="shrink-0 overflow-hidden rounded-[10px]"
              style={{ background: "var(--fill-quaternary)" }}
            >
              <MiniMap skeleton={skeleton} width={56} height={56} />
            </div>
            <div className="min-w-0">
              <h2 className="text-title truncate">{detail.name}</h2>
              <p className="text-footnote vibrant-secondary mt-0.5 truncate">
                {detail.city ? `${detail.city} · ` : ""}
                {RING_LABELS[detail.ring]} · {detail.houseCount} Adressen · Score{" "}
                {detail.score}
              </p>
            </div>
          </div>
        )
      }
    >
      {!detail ? (
        <div className="px-5 py-8">
          <div
            className="h-4 w-44 animate-pulse rounded-full"
            style={{ background: "var(--fill-quaternary)" }}
          />
        </div>
      ) : (
        <div className="px-5 pb-28">
          <div className="mt-1">
            <h3 className="text-footnote vibrant-secondary mb-1 uppercase">Rundkurs</h3>
            <Row label="Laufstrecke" value={formatDistance(detail.route.totalM)} />
            <Row label="Geschätzte Dauer" value={formatMinutes(detail.estMinutes)} />
            <Row label="Abschnitte" value={detail.segmentCount} />
            <Row
              label="Verteilstrecke"
              value={formatDistance(detail.lengthM)}
            />
            <Row
              label="Wege ohne Verteilen"
              value={
                detail.route.repeatM + detail.route.connectorM > 0
                  ? `${formatDistance(
                      detail.route.repeatM + detail.route.connectorM,
                    )} (${Math.round(
                      ((detail.route.repeatM + detail.route.connectorM) /
                        Math.max(1, detail.route.totalM)) *
                        100,
                    )} %)`
                  : "keine"
              }
            />
            {detail.route.parts > 1 && (
              <Row
                label="Getrennte Teile"
                value={`${detail.route.parts} · ${formatDistance(detail.route.transferM)} Umsetzen`}
              />
            )}
            <Row label="Anfahrt vom Start" value={formatDistance(detail.distanceFromCenterM)} />
            <Row
              label="Datenlage"
              value={`${confidenceLabel(detail.confidence)} · ${detail.confidence}/100`}
            />
          </div>

          <div className="mt-6">
            <h3 className="text-footnote vibrant-secondary mb-1 uppercase">Warum lohnt es</h3>
            <FactorBars breakdown={detail.breakdown} />
            <p
              className="text-caption mt-2"
              style={{ color: "var(--label-tertiary)" }}
            >
              Heuristik aus OpenStreetMap-Daten. Keine Ertrags- oder Erfolgsprognose.
            </p>
          </div>

          <div className="mt-6">
            <h3 className="text-footnote vibrant-secondary mb-1 uppercase">
              Straßen ({detail.streets.length})
            </h3>
            {detail.streets.map((s) => (
              <Row
                key={s.name}
                label={
                  <span className="flex items-baseline gap-1.5">
                    <span>{s.name}</span>
                    {s.doneCount === s.segments && (
                      <span className="text-caption" style={{ color: "var(--color-status-done)" }}>
                        erledigt
                      </span>
                    )}
                  </span>
                }
                value={`${s.houseCount} Adr. · ${formatDistance(s.lengthM)}`}
              />
            ))}
          </div>
        </div>
      )}

      {detail && (
        <div
          className="material absolute inset-x-0 bottom-0 flex gap-2 px-5 pt-3"
          style={{
            paddingBottom: "calc(1rem + var(--spacing-safe-bottom))",
            boxShadow: "0 -0.5px 0 var(--separator)",
          }}
        >
          <Button
            variant="tinted"
            size="lg"
            className="flex-1"
            onClick={() => router.push(`/?revier=${detail.id}`)}
          >
            Auf der Karte
          </Button>
          <Button
            variant="filled"
            size="lg"
            feedback
            disabled={starting}
            className="flex-1"
            onClick={() => void startWalk()}
          >
            Lauf starten
          </Button>
        </div>
      )}
    </Sheet>
  );
}
