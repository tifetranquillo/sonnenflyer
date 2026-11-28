"use client";

import { motion } from "motion/react";
import { Card } from "@/components/ui/Card";
import { formatDistance } from "@/components/map/SegmentSheet";
import { MiniMap, type SkeletonLine } from "./MiniMap";
import { AREA } from "@/lib/config";
import { confidenceLabel } from "@/lib/scoring";
import { SPRING, haptic } from "@/lib/motion";

export type DistrictListItem = {
  id: number;
  name: string;
  city: string | null;
  /** Straßen im Revier, die gewichtigste zuerst. */
  streets: string[];
  ring: number;
  score: number;
  confidence: number;
  coveragePct: number;
  houseCount: number;
  segmentCount: number;
  lengthM: number;
  routeM: number;
  distanceFromCenterM: number;
  estMinutes: number;
  skeleton: SkeletonLine[];
};

export function DistrictCard({
  district,
  rank,
  onOpen,
}: {
  district: DistrictListItem;
  rank: number;
  onOpen: () => void;
}) {
  const done = district.coveragePct >= 100;

  return (
    <motion.button
      layout
      transition={SPRING.default}
      whileTap={{ scale: 0.985 }}
      onPointerDown={() => haptic(5)}
      onClick={onOpen}
      className="w-full text-left"
      style={{ opacity: done ? 0.55 : 1 }}
    >
      <Card className="flex gap-3 p-3">
        <div
          className="shrink-0 self-center overflow-hidden rounded-[10px]"
          style={{ background: "var(--fill-quaternary)" }}
        >
          <MiniMap skeleton={district.skeleton} width={74} height={74} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-headline truncate">{district.name}</h3>
            <ScorePill score={district.score} rank={rank} confidence={district.confidence} />
          </div>

          <p className="text-footnote vibrant-secondary mt-0.5 truncate">
            {district.city && district.city !== AREA.city ? `${district.city} · ` : ""}
            {district.houseCount} Adressen · {formatMinutes(district.estMinutes)} ·{" "}
            {formatDistance(district.distanceFromCenterM)} hin
          </p>

          {/* Straßennamen statt Score-Prosa: die kennt er, die Zahlen nicht. */}
          <p
            className="text-caption mt-1 truncate"
            style={{ color: "var(--label-tertiary)" }}
          >
            {district.streets.slice(1, 5).join(" · ") || district.streets[0]}
          </p>

          <div className="mt-2 flex items-center gap-2">
            <div
              className="h-1.5 flex-1 overflow-hidden rounded-full"
              style={{ background: "var(--fill-quaternary)" }}
            >
              <motion.div
                className="h-full rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${district.coveragePct}%` }}
                transition={SPRING.default}
                style={{ background: "var(--color-status-done)" }}
              />
            </div>
            <span
              className="text-caption tabular shrink-0"
              style={{ color: "var(--label-tertiary)" }}
            >
              {district.coveragePct > 0
                ? `${district.coveragePct} % erledigt`
                : `${formatDistance(district.routeM)} Rundkurs`}
            </span>
          </div>
        </div>
      </Card>
    </motion.button>
  );
}

function ScorePill({
  score,
  rank,
  confidence,
}: {
  score: number;
  rank: number;
  confidence: number;
}) {
  const color = score >= 70 ? "#30d158" : score >= 50 ? "#ff9f0a" : "#8e8e93";
  const confidenceColor =
    confidence >= 70 ? "#30d158" : confidence >= 40 ? "#ff9f0a" : "#ff453a";
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {rank < 3 && (
        <span
          className="text-caption rounded-full px-1.5 py-0.5 font-bold"
          style={{ background: "var(--color-accent-soft)", color: "var(--color-accent)" }}
        >
          #{rank + 1}
        </span>
      )}
      <span
        className="h-1.5 w-1.5 rounded-full"
        title={confidenceLabel(confidence)}
        style={{ background: confidenceColor }}
      />
      <span
        className="text-footnote tabular rounded-[8px] px-2 py-0.5 font-bold"
        style={{ background: `${color}24`, color }}
      >
        {score}
      </span>
    </div>
  );
}

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m}`;
}
