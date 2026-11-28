"use client";

import { motion } from "motion/react";
import { formatDistance } from "@/components/map/SegmentSheet";
import { Card } from "@/components/ui/Card";
import { AREA } from "@/lib/config";
import { SPRING, haptic } from "@/lib/motion";
import { formatDate, formatHours, formatTime } from "@/lib/time";

export type WalkHistoryItem = {
  id: number;
  startedAt: string;
  endedAt: string | null;
  durationS: number;
  distanceM: number;
  flyersDistributed: number;
  flyersPerHour: number;
  segmentCount: number;
  houseCount: number;
  note: string | null;
  weather: string | null;
  districtName: string | null;
  districtCity: string | null;
};

export function WalkCard({
  item,
  onOpen,
}: {
  item: WalkHistoryItem;
  onOpen: () => void;
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.985 }}
      transition={SPRING.snappy}
      onPointerDown={() => haptic(6)}
      onClick={onOpen}
      className="block w-full text-left"
    >
      <Card className="p-3.5">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-headline min-w-0 truncate">
            {item.districtName ?? "Freier Lauf"}
          </h3>
          <span
            className="text-footnote tabular shrink-0"
            style={{ color: "var(--label-tertiary)" }}
          >
            {formatDate(item.startedAt)}
          </span>
        </div>

        <p className="text-footnote vibrant-secondary mt-0.5 truncate">
          {item.districtCity && item.districtCity !== AREA.city
            ? `${item.districtCity} · `
            : ""}
          {formatTime(item.startedAt)} Uhr · {formatHours(item.durationS)} ·{" "}
          {formatDistance(item.distanceM)}
        </p>

        <div className="mt-2.5 flex items-end gap-4">
          <Figure value={item.flyersDistributed} label="Flyer" accent />
          <Figure value={item.flyersPerHour} label="pro Stunde" />
          <Figure value={item.houseCount} label="Adressen" />
          <Figure value={item.segmentCount} label="Abschnitte" />
        </div>

        {item.note && (
          <p
            className="text-footnote mt-2 line-clamp-2"
            style={{ color: "var(--label-secondary)" }}
          >
            {item.note}
          </p>
        )}
      </Card>
    </motion.button>
  );
}

function Figure({
  value,
  label,
  accent = false,
}: {
  value: number;
  label: string;
  accent?: boolean;
}) {
  return (
    <div>
      <p
        className="text-headline tabular"
        style={accent ? { color: "var(--color-accent)" } : undefined}
      >
        {value.toLocaleString("de-DE")}
      </p>
      <p className="text-caption" style={{ color: "var(--label-tertiary)" }}>
        {label}
      </p>
    </div>
  );
}
