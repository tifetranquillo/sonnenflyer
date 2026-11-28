"use client";

import { motion, useAnimationControls } from "motion/react";
import { useEffect, useRef } from "react";
import { SPRING, haptic } from "@/lib/motion";

/**
 * Flyer-Zähler für eine Hand. Die Tasten liegen im unteren Drittel, reagieren
 * auf Pointer-Down und quittieren jeden Treffer haptisch — man zählt im Gehen,
 * ohne hinzusehen.
 */
export function FlyerCounter({
  value,
  onChange,
}: {
  value: number;
  onChange: (next: number) => void;
}) {
  const controls = useAnimationControls();
  const previous = useRef(value);

  useEffect(() => {
    if (value === previous.current) return;
    previous.current = value;
    // Der Impuls startet am aktuellen Wert und ist jederzeit erneut auslösbar.
    void controls.start({ scale: [1.14, 1] }, SPRING.momentum);
  }, [value, controls]);

  const bump = (delta: number) => {
    haptic(delta >= 10 ? [9, 28, 12] : 9);
    onChange(Math.max(0, value + delta));
  };

  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <motion.div
          animate={controls}
          className="text-display tabular leading-none"
          style={{ transformOrigin: "left center" }}
        >
          {value}
        </motion.div>
        <div className="text-footnote vibrant-secondary mt-0.5">Flyer verteilt</div>
      </div>

      <motion.button
        whileTap={{ scale: 0.94 }}
        transition={SPRING.snappy}
        onPointerDown={() => bump(-1)}
        aria-label="Einen Flyer abziehen"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-headline font-semibold"
        style={{ background: "var(--fill-quaternary)", color: "var(--label-secondary)" }}
      >
        −
      </motion.button>

      <motion.button
        whileTap={{ scale: 0.94 }}
        transition={SPRING.snappy}
        onPointerDown={() => bump(10)}
        className="flex h-14 min-w-14 shrink-0 items-center justify-center rounded-full text-headline font-bold"
        style={{ background: "var(--color-accent-soft)", color: "var(--color-accent)" }}
      >
        +10
      </motion.button>

      <motion.button
        whileTap={{ scale: 0.94 }}
        transition={SPRING.snappy}
        onPointerDown={() => bump(1)}
        className="flex h-16 min-w-16 shrink-0 items-center justify-center rounded-full text-title font-bold"
        style={{ background: "var(--color-accent)", color: "#fff", boxShadow: "0 4px 16px #0a84ff4d" }}
      >
        +1
      </motion.button>
    </div>
  );
}
