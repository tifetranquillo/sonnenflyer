"use client";

import { motion } from "motion/react";
import { formatDistance } from "@/components/map/SegmentSheet";
import { SPRING, haptic } from "@/lib/motion";
import { formatDuration } from "@/lib/time";

/**
 * Schwebende Leiste über der Karte: Dauer, Strecke, Fortschritt. Die Karte
 * läuft darunter weiter durch.
 */
export function WalkHud({
  title,
  elapsedS,
  distanceM,
  houses,
  houseTarget,
  gps,
  pending,
  paused,
  onPause,
  onFinish,
}: {
  title: string;
  elapsedS: number;
  distanceM: number;
  houses: number;
  houseTarget: number | null;
  gps: { accuracyM: number | null; error: string | null };
  pending: number;
  paused: boolean;
  onPause: () => void;
  onFinish: () => void;
}) {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 z-20 p-3"
      style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top, 0px))" }}
    >
      <div
        className="material pointer-events-auto rounded-[var(--radius-card)] px-4 py-2.5"
        style={{ boxShadow: "0 1px 3px #0000001f" }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-footnote vibrant-secondary truncate">{title}</div>
            <div className="mt-0.5 flex items-baseline gap-3">
              <span className="text-title tabular">{formatDuration(elapsedS)}</span>
              <span className="text-footnote tabular vibrant-secondary">
                {formatDistance(distanceM)}
              </span>
              <span className="text-footnote tabular vibrant-secondary">
                {houses}
                {houseTarget !== null ? ` / ${houseTarget}` : ""} Adr.
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <motion.button
              whileTap={{ scale: 0.94 }}
              transition={SPRING.snappy}
              onPointerDown={() => {
                haptic(7);
                onPause();
              }}
              aria-label={paused ? "Lauf fortsetzen" : "Lauf pausieren"}
              className="flex h-11 w-11 items-center justify-center rounded-full"
              style={{ background: "var(--fill-quaternary)", color: "var(--label)" }}
            >
              {paused ? <PlayIcon /> : <PauseIcon />}
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.94 }}
              transition={SPRING.snappy}
              onPointerDown={() => haptic(9)}
              onClick={onFinish}
              className="text-footnote flex h-11 items-center rounded-full px-4 font-semibold"
              style={{ background: "#ff453a24", color: "#ff453a" }}
            >
              Beenden
            </motion.button>
          </div>
        </div>

        {houseTarget !== null && (
          <div
            className="mt-2 h-1 overflow-hidden rounded-full"
            style={{ background: "var(--fill-quaternary)" }}
          >
            <motion.div
              className="h-full rounded-full"
              animate={{ width: `${Math.min(100, (houses / Math.max(1, houseTarget)) * 100)}%` }}
              transition={SPRING.default}
              style={{ background: "var(--color-status-done)" }}
            />
          </div>
        )}

        <GpsLine gps={gps} pending={pending} paused={paused} />
      </div>
    </div>
  );
}

function GpsLine({
  gps,
  pending,
  paused,
}: {
  gps: { accuracyM: number | null; error: string | null };
  pending: number;
  paused: boolean;
}) {
  const text = paused
    ? "Pausiert — kein Tracking"
    : gps.error
      ? gps.error
      : gps.accuracyM === null
        ? "Suche Satelliten …"
        : `GPS ±${gps.accuracyM} m${pending > 0 ? ` · ${pending} Punkte warten` : ""}`;

  const color = paused
    ? "var(--label-tertiary)"
    : gps.error
      ? "#ff9f0a"
      : gps.accuracyM !== null && gps.accuracyM <= 30
        ? "var(--color-status-done)"
        : "var(--label-secondary)";

  return (
    <div className="mt-1.5 flex items-center gap-1.5">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      <span className="text-caption" style={{ color }}>
        {text}
      </span>
    </div>
  );
}

function PauseIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
      <rect x="6.5" y="4.5" width="4" height="15" rx="1.4" />
      <rect x="13.5" y="4.5" width="4" height="15" rx="1.4" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
      <path d="M7.5 4.8 19 12 7.5 19.2z" />
    </svg>
  );
}
