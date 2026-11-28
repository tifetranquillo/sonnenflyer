import type { Transition } from "motion/react";

/**
 * Apples Feder-Parameter (Dämpfung + Response) auf Motions bounce/duration
 * übersetzt. Standard ist kritisch gedämpft — Überschwingen gibt es nur,
 * wenn die Geste selbst Impuls getragen hat.
 */
export const SPRING = {
  /** Default für alles, was keine Geste war. Dämpfung 1.0 / Response 0.4 */
  default: { type: "spring", bounce: 0, duration: 0.4 },
  /** Schnelle Zustandswechsel, z. B. Segmented Control. */
  snappy: { type: "spring", bounce: 0, duration: 0.28 },
  /** Nach einem Flick oder Wurf. Dämpfung ~0.8 / Response 0.4 */
  momentum: { type: "spring", bounce: 0.22, duration: 0.4 },
  /** Sheets und Drawer. Dämpfung 0.8 / Response 0.3 */
  sheet: { type: "spring", bounce: 0.2, duration: 0.34 },
} satisfies Record<string, Transition>;

/**
 * Apples Projektionsfunktion aus "Designing Fluid Interfaces". Schätzt, wo
 * ein Wurf zur Ruhe käme — nicht die Lehrbuch-Formel v²/2a, sondern der
 * exponentielle Abfall, den iOS tatsächlich verwendet.
 */
export function project(initialVelocity: number, decelerationRate = 0.998): number {
  return ((initialVelocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/**
 * Progressiver Widerstand jenseits einer Grenze: je weiter darüber hinaus
 * gezogen wird, desto weniger folgt das Element.
 */
export function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

export function nearest(value: number, candidates: number[]): number {
  return candidates.reduce((best, c) =>
    Math.abs(c - value) < Math.abs(best - value) ? c : best,
  );
}

/** Verfolgt die letzten Pointer-Positionen, um beim Loslassen v zu kennen. */
export class VelocityTracker {
  private samples: { value: number; time: number }[] = [];

  constructor(private windowMs = 100) {}

  add(value: number, time = performance.now()) {
    this.samples.push({ value, time });
    while (this.samples.length > 2 && time - this.samples[0].time > this.windowMs) {
      this.samples.shift();
    }
  }

  /** Geschwindigkeit in px/s. */
  get(): number {
    if (this.samples.length < 2) return 0;
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    const dt = last.time - first.time;
    return dt <= 0 ? 0 : ((last.value - first.value) / dt) * 1000;
  }

  reset() {
    this.samples = [];
  }
}

export function haptic(pattern: number | number[] = 8) {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    navigator.vibrate(pattern);
  }
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
