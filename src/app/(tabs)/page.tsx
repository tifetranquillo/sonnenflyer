"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { MapView, type MapControls } from "@/components/map/MapView";
import { SegmentSheet } from "@/components/map/SegmentSheet";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { openLineColor, STATUS_COLORS } from "@/lib/config";
import type { LngLat } from "@/lib/geo";
import { BASEMAP_OPTIONS, hasMapKey, type BaseMap } from "@/lib/map/styles";
import { SPRING, haptic } from "@/lib/motion";
import { useDarkMode } from "@/lib/useColorScheme";

type FocusedDistrict = {
  id: number;
  name: string;
  houseCount: number;
  route: { coordinates: LngLat[]; totalM: number };
};

export default function MapPage() {
  const dark = useDarkMode();
  const [basemap, setBasemap] = useState<BaseMap>("streets");
  const [showScore, setShowScore] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [focus, setFocus] = useState<FocusedDistrict | null>(null);
  const controls = useRef<MapControls | null>(null);

  const onStatusChange = useCallback((id: number, status: string) => {
    controls.current?.setSegmentStatus(id, status);
  }, []);

  // `?revier=` aus der Revier-Liste: Rundkurs einzeichnen und hinzoomen.
  // Bewusst über die Adresse gelesen statt über useSearchParams, damit die
  // Seite keine Suspense-Grenze braucht.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("revier");
    if (!id) return;
    let active = true;
    void fetch(`/api/districts/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: FocusedDistrict | null) => active && d && setFocus(d));
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="absolute inset-0">
      <MapView
        basemap={basemap}
        dark={dark}
        controlsRef={controls}
        showScore={showScore}
        selectedId={selectedId}
        onSelect={setSelectedId}
        route={focus?.route.coordinates}
        fitTo={focus?.route.coordinates ?? null}
      />

      {/* Schwebende Chrome-Schicht: Inhalt läuft darunter durch. */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3"
        style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top, 0px))" }}
      >
        <div className="pointer-events-auto">
          <SegmentedControl
            layoutId="basemap"
            options={BASEMAP_OPTIONS}
            value={basemap}
            onChange={setBasemap}
          />
        </div>

        <motion.button
          whileTap={{ scale: 0.95 }}
          transition={SPRING.snappy}
          onPointerDown={() => {
            haptic(5);
            setShowScore((v) => !v);
          }}
          className="material pointer-events-auto flex min-h-11 items-center gap-1.5 rounded-[11px] px-3 text-footnote font-semibold"
          style={{
            color: showScore ? "var(--color-accent)" : "var(--label-secondary)",
            boxShadow: "0 1px 3px #0000001f",
          }}
        >
          <FlameIcon />
          Potenzial
        </motion.button>
      </div>

      {focus && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING.default}
          className="pointer-events-none absolute inset-x-0 z-20 flex justify-center px-3"
          style={{ top: "calc(4.25rem + env(safe-area-inset-top, 0px))" }}
        >
          <div
            className="material pointer-events-auto flex max-w-full items-center gap-2 rounded-full py-1.5 pr-1.5 pl-3.5"
            style={{ boxShadow: "0 1px 3px #0000001f" }}
          >
            <span className="text-footnote truncate font-semibold">{focus.name}</span>
            <span className="text-caption vibrant-secondary shrink-0">
              {(focus.route.totalM / 1000).toFixed(1)} km Rundkurs
            </span>
            <button
              onPointerDown={() => {
                haptic(5);
                setFocus(null);
              }}
              aria-label="Rundkurs ausblenden"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-footnote"
              style={{ background: "var(--fill-quaternary)", color: "var(--label-secondary)" }}
            >
              ✕
            </button>
          </div>
        </motion.div>
      )}

      <Legend showScore={showScore} dark={dark} />

      {!hasMapKey && <MapKeyHint />}

      <SegmentSheet
        segmentId={selectedId}
        onClose={() => setSelectedId(null)}
        onStatusChange={onStatusChange}
      />
    </main>
  );
}

function Legend({ showScore, dark }: { showScore: boolean; dark: boolean }) {
  const items = showScore
    ? [
        { color: "#30d158", label: "lohnend" },
        { color: "#ffd60a", label: "gut" },
        { color: "#ff9f0a", label: "mittel" },
        { color: "#ff453a", label: "schwach" },
      ]
    : [
        { color: openLineColor(dark), label: "Offen" },
        { color: STATUS_COLORS.partial, label: "Teilweise" },
        { color: STATUS_COLORS.done, label: "Erledigt" },
        { color: STATUS_COLORS.blocked, label: "Gesperrt" },
      ];

  return (
    <motion.div
      layout
      transition={SPRING.default}
      className="material absolute left-3 z-20 flex flex-col gap-1 rounded-[11px] px-2.5 py-2"
      style={{
        bottom: "calc(5.25rem + var(--spacing-safe-bottom))",
        boxShadow: "0 1px 3px #0000001f",
      }}
    >
      {items.map((item) => (
        <div key={item.label} className="flex items-center gap-1.5">
          <span
            className="h-[3px] w-4 rounded-full"
            style={{ background: item.color }}
          />
          <span className="text-caption vibrant-secondary">{item.label}</span>
        </div>
      ))}
    </motion.div>
  );
}

function MapKeyHint() {
  return (
    <div
      className="material absolute inset-x-3 z-20 rounded-[var(--radius-card)] px-4 py-3"
      style={{ bottom: "calc(5.25rem + var(--spacing-safe-bottom))" }}
    >
      <p className="text-footnote">
        <strong>Kein MapTiler-Key.</strong> Die Karte nutzt freie Ersatz-Tiles.
        Für scharfe Satellitenbilder einen kostenlosen Key in{" "}
        <code>.env.local</code> als <code>NEXT_PUBLIC_MAPTILER_KEY</code> eintragen.
      </p>
    </div>
  );
}

function FlameIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3s4.5 3.6 4.5 8.1a4.5 4.5 0 0 1-9 0c0-1.3.5-2.4 1.1-3.3" />
      <path d="M12 20.5a3.4 3.4 0 0 0 3.4-3.4c0-2.3-3.4-4.6-3.4-4.6s-3.4 2.3-3.4 4.6A3.4 3.4 0 0 0 12 20.5z" />
    </svg>
  );
}
