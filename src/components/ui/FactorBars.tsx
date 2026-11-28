"use client";

import { motion } from "motion/react";
import { SPRING } from "@/lib/motion";
import { SCORE_LABELS } from "@/lib/scoring/score";
import { WEIGHTS } from "@/lib/scoring/weights";

/**
 * Score-Begründung als Balken. Dieselbe Darstellung für Abschnitte und
 * Reviere, damit beide Ansichten vergleichbar bleiben.
 */
export function FactorBars({ breakdown }: { breakdown: Record<string, number> }) {
  return (
    <>
      {Object.keys(WEIGHTS).map((factor) => (
        <FactorBar
          key={factor}
          label={SCORE_LABELS[factor] ?? factor}
          value={breakdown[factor] ?? 0}
          weightLabel={`${Math.round(WEIGHTS[factor as keyof typeof WEIGHTS] * 100)}%`}
        />
      ))}
      {/* Masse ist kein Gewicht, sondern ein Dämpfer auf das Ergebnis. */}
      {breakdown.substance !== undefined && breakdown.substance < 0.999 && (
        <FactorBar
          label={SCORE_LABELS.substance}
          value={breakdown.substance}
          weightLabel="×"
        />
      )}
    </>
  );
}

export function FactorBar({
  label,
  value,
  weightLabel,
}: {
  label: string;
  value: number;
  weightLabel: string;
}) {
  return (
    <div className="flex items-center gap-3 py-1.5">
      <span className="text-footnote w-36 shrink-0" style={{ color: "var(--label-secondary)" }}>
        {label}
      </span>
      <div
        className="h-1.5 flex-1 overflow-hidden rounded-full"
        style={{ background: "var(--fill-quaternary)" }}
      >
        <motion.div
          className="h-full rounded-full"
          initial={{ width: 0 }}
          animate={{ width: `${Math.round(value * 100)}%` }}
          transition={SPRING.default}
          style={{ background: "var(--color-accent)" }}
        />
      </div>
      <span
        className="text-caption tabular w-8 shrink-0 text-right"
        style={{ color: "var(--label-tertiary)" }}
      >
        {weightLabel}
      </span>
    </div>
  );
}
