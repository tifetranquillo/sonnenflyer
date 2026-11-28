"use client";

import { motion } from "motion/react";
import { SPRING, haptic } from "@/lib/motion";

type Variant = "filled" | "tinted" | "plain" | "destructive";

type Props = React.ComponentProps<typeof motion.button> & {
  variant?: Variant;
  size?: "md" | "lg";
  /** Haptisches Feedback beim Druck, für bedeutsame Aktionen. */
  feedback?: boolean;
};

const VARIANTS: Record<Variant, React.CSSProperties> = {
  filled: { background: "var(--color-accent)", color: "#fff" },
  tinted: { background: "var(--color-accent-soft)", color: "var(--color-accent)" },
  plain: { background: "transparent", color: "var(--color-accent)" },
  destructive: { background: "#ff453a1f", color: "#ff453a" },
};

export function Button({
  variant = "filled",
  size = "md",
  feedback = false,
  className = "",
  onPointerDown,
  ...props
}: Props) {
  return (
    <motion.button
      // Skalierung auf den Druck hin, Feder beim Zurückfedern.
      whileTap={{ scale: 0.97 }}
      transition={SPRING.snappy}
      onPointerDown={(e) => {
        if (feedback) haptic(8);
        onPointerDown?.(e);
      }}
      className={`inline-flex items-center justify-center gap-1.5 font-semibold select-none disabled:opacity-40 ${
        size === "lg"
          ? "min-h-[3.25rem] rounded-[14px] px-6 text-headline"
          : "min-h-11 rounded-[var(--radius-control)] px-4 text-body"
      } ${className}`}
      style={{ ...VARIANTS[variant], ...props.style }}
      {...props}
    />
  );
}
