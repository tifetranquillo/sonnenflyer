"use client";

import { AnimatePresence, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { SPRING } from "@/lib/motion";
import { useOnline } from "@/lib/useOnline";

/**
 * Hintergrunddienste der App-Hülle: Service Worker anmelden und den
 * Netz-Zustand zeigen. Beides gehört in jeden Screen, nicht in einen.
 */
export function AppShell() {
  const online = useOnline();
  const path = usePathname();
  // Im Lauf-Screen sagt die HUD-Zeile schon, wie viele Punkte warten — dort
  // wäre die Pille Doppelung und läge über dem Flyer-Zähler.
  const inWalk = path === "/lauf";
  // Auf der Karte sitzt unten links die Legende; die Pille steigt darüber.
  const bottom = path === "/" ? "11.6rem" : "4.9rem";

  useEffect(() => {
    // Im Dev-Modus nicht: ein Cache über `_next/static` legt das
    // Hot-Reloading lahm.
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);

  return (
    <AnimatePresence>
      {!online && !inWalk && (
        <motion.div
          // Über der Tab-Bar, damit die Pille nichts Wichtiges verdeckt.
          className="pointer-events-none fixed inset-x-0 z-40 flex justify-center"
          style={{ bottom: `calc(${bottom} + var(--spacing-safe-bottom))` }}
          initial={{ opacity: 0, y: 12, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.94 }}
          transition={SPRING.sheet}
          role="status"
        >
          <span
            className="material text-footnote flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium"
            style={{ boxShadow: "0 2px 10px #00000026", color: "var(--label)" }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: "#ff9f0a" }}
            />
            Offline — Aufzeichnung läuft weiter
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
