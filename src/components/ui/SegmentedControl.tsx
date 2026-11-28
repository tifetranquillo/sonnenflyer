"use client";

import { motion } from "motion/react";
import { SPRING, haptic } from "@/lib/motion";

type Option<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Eindeutig je Instanz, damit sich zwei Controls nicht die Pille teilen. */
  layoutId: string;
};

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
}: Props<T>) {
  return (
    <div
      className="material inline-flex gap-0.5 rounded-[11px] p-0.5"
      style={{ boxShadow: "0 1px 3px #0000001f" }}
      role="tablist"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            role="tab"
            aria-selected={active}
            // Reaktion auf den Druck, nicht auf das Loslassen.
            onPointerDown={() => {
              if (!active) {
                haptic(5);
                onChange(option.value);
              }
            }}
            className="relative isolate rounded-[9px] px-3.5 py-1.5 text-footnote font-semibold transition-opacity active:opacity-70"
            style={{ color: active ? "var(--label)" : "var(--label-secondary)" }}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={SPRING.snappy}
                className="absolute inset-0 -z-10 rounded-[9px]"
                style={{
                  background: "var(--bg-elevated)",
                  boxShadow: "0 1px 4px #00000024",
                }}
              />
            )}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
