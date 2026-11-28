"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useTransform,
  type AnimationPlaybackControls,
} from "motion/react";
import { SPRING, VelocityTracker, haptic, nearest, prefersReducedMotion, project, rubberband } from "@/lib/motion";

type SheetProps = {
  open: boolean;
  onClose: () => void;
  /** Haltepunkte als Anteil der Viewport-Höhe, aufsteigend. */
  detents?: number[];
  /** Index des Haltepunkts beim Öffnen. */
  initialDetent?: number;
  /** Abdunkeln und Hintergrund blockieren — nur für modale Aufgaben. */
  modal?: boolean;
  children: React.ReactNode;
  /** Bereich, der immer sichtbar bleibt und die Geste entgegennimmt. */
  header?: React.ReactNode;
};

const CLOSE_VELOCITY = 450;

/**
 * `useLayoutEffect` warnt bei SSR. Im Browser muss die Startposition aber vor
 * dem ersten Bild stehen, sonst blitzt kurz das voll geöffnete Sheet auf.
 */
const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function Sheet({
  open,
  onClose,
  detents = [0.42, 0.92],
  initialDetent = 0,
  modal = false,
  header,
  children,
}: SheetProps) {
  const [vh, setVh] = useState(0);
  const y = useMotionValue(0);
  const animationRef = useRef<AnimationPlaybackControls | null>(null);
  const tracker = useRef(new VelocityTracker());
  const dragState = useRef<{ startY: number; startPointer: number } | null>(null);
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    const measure = () => setVh(window.innerHeight);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const maxFraction = Math.max(...detents);
  const sheetHeight = vh * maxFraction;
  /** y-Werte der Haltepunkte: 0 = voll ausgefahren, sheetHeight = geschlossen. */
  const snapPoints = detents.map((d) => sheetHeight - vh * d);
  const closedY = sheetHeight;

  /**
   * Die Höhe folgt der Verschiebung, statt das Panel als Ganzes nach unten zu
   * schieben: so bleibt die Unterkante am Bildschirmrand und wächst bzw.
   * schrumpft nach oben. Würde ein fest hohes Panel nach unten wandern,
   * rutschte seine Unterkante — und mit ihr jede angeheftete Aktionsleiste
   * („Speichern", „Lauf starten") — aus dem sichtbaren Bereich.
   */
  const height = useTransform(y, (value) => Math.max(0, sheetHeight - value));

  const animateTo = useCallback(
    (target: number, velocity = 0) => {
      animationRef.current?.stop();
      if (prefersReducedMotion()) {
        animationRef.current = animate(y, target, { duration: 0.2, ease: "easeOut" });
        return;
      }
      animationRef.current = animate(y, target, {
        ...SPRING.sheet,
        velocity,
      });
    },
    [y],
  );

  // Öffnen und Schließen. Das Element bleibt bis zum Ende der Animation
  // montiert, damit der Weg hinaus derselbe ist wie der Weg herein.
  useIsoLayoutEffect(() => {
    if (!vh) return;
    if (open) {
      setMounted(true);
      if (y.get() === 0 && !dragState.current) y.set(closedY);
      animateTo(snapPoints[Math.min(initialDetent, snapPoints.length - 1)]);
    } else if (mounted) {
      animationRef.current?.stop();
      const controls = animate(y, closedY, SPRING.default);
      animationRef.current = controls;
      controls.then(() => setMounted(false));
    }
    // snapPoints wird aus vh abgeleitet, daher reicht vh als Abhängigkeit.
  }, [open, vh]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    // Eine laufende Animation darf jederzeit gegriffen werden: wir starten
    // vom aktuellen Bildschirmwert, nicht vom Ziel.
    animationRef.current?.stop();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragState.current = { startY: y.get(), startPointer: e.clientY };
    tracker.current.reset();
    tracker.current.add(e.clientY);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const state = dragState.current;
    if (!state) return;
    tracker.current.add(e.clientY);

    const raw = state.startY + (e.clientY - state.startPointer);
    const top = snapPoints[snapPoints.length - 1];

    // Über den höchsten Haltepunkt hinaus gibt das Sheet progressiv nach.
    y.set(raw < top ? top + rubberband(raw - top, sheetHeight) : raw);
  };

  const endDrag = (e: React.PointerEvent) => {
    if (!dragState.current) return;
    dragState.current = null;
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);

    const velocity = tracker.current.get();
    const projected = y.get() + project(velocity);

    // Ein klarer Wurf nach unten schließt, unabhängig von der Position.
    if (velocity > CLOSE_VELOCITY || projected > closedY - vh * detents[0] * 0.5) {
      haptic(6);
      animateTo(closedY, velocity);
      onClose();
      return;
    }

    const target = nearest(projected, snapPoints);
    animateTo(target, velocity);
  };

  if (!mounted || !vh) return null;

  return (
    <>
      {modal && (
        <motion.div
          className="fixed inset-0 z-40 bg-black/25"
          initial={{ opacity: 0 }}
          animate={{ opacity: open ? 1 : 0 }}
          transition={SPRING.default}
          onPointerDown={onClose}
        />
      )}

      <motion.div
        style={{ height }}
        className="material fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-[var(--radius-sheet)]"
        // Helle Oberkante: das Licht, das sich im Material fängt.
        role="dialog"
        aria-modal={modal}
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-px rounded-t-[var(--radius-sheet)]"
          style={{ background: "var(--separator)" }}
        />
        <div
          className="shrink-0 cursor-grab touch-none select-none active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <div className="flex justify-center pt-2.5 pb-1">
            <div
              className="h-[5px] w-9 rounded-full"
              style={{ background: "var(--label-tertiary)" }}
            />
          </div>
          {header}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </motion.div>
    </>
  );
}
