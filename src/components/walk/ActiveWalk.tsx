"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapView, type MapControls } from "@/components/map/MapView";
import { SegmentSheet } from "@/components/map/SegmentSheet";
import type { LngLat } from "@/lib/geo";
import { haptic } from "@/lib/motion";
import { useDarkMode } from "@/lib/useColorScheme";
import { useTracker } from "@/lib/walk/useTracker";
import { FinishSheet } from "./FinishSheet";
import { FlyerCounter } from "./FlyerCounter";
import { WalkHud } from "./WalkHud";
import type { WalkData } from "./types";

/**
 * Der laufende Lauf. Karte im Vollbild, Zähler und Steuerung im unteren
 * Drittel — alles einhändig erreichbar.
 */
export function ActiveWalk({
  walk,
  onReload,
  onFinished,
}: {
  walk: WalkData;
  onReload: () => Promise<WalkData | null>;
  onFinished: () => void;
}) {
  const dark = useDarkMode();
  const controls = useRef<MapControls | null>(null);

  const [paused, setPaused] = useState(false);
  const [pausedS, setPausedS] = useState(walk.pausedS);
  const pausedAt = useRef<number | null>(null);
  const [flyers, setFlyers] = useState(walk.flyersCounted);
  const [track, setTrack] = useState<LngLat[]>(walk.track);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [current, setCurrent] = useState(walk);
  const [, setTick] = useState(0);

  const tracker = useTracker(walk.id, paused);

  // Sekundentakt für die Uhr. Ein Intervall, nicht pro Komponente eines.
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  // Der eigene Weg wächst sofort mit, ohne auf den Server zu warten.
  useEffect(() => {
    if (!tracker.position) return;
    setTrack((t) => [...t, tracker.position!]);
  }, [tracker.position]);

  const { reportCounter } = tracker;
  useEffect(() => {
    reportCounter(flyers);
  }, [flyers, reportCounter]);

  const startedMs = Date.parse(walk.startedAt);
  const livePause = pausedAt.current ? (Date.now() - pausedAt.current) / 1000 : 0;
  const elapsedS = Math.max(
    0,
    Math.round((Date.now() - startedMs) / 1000 - pausedS - livePause),
  );

  const togglePause = useCallback(() => {
    if (pausedAt.current === null) {
      pausedAt.current = Date.now();
      setPaused(true);
      void fetch(`/api/walks/${walk.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flyersCounted: flyers, pausedS }),
      });
      return;
    }

    const added = Math.round((Date.now() - pausedAt.current) / 1000);
    pausedAt.current = null;
    const total = pausedS + added;
    setPausedS(total);
    setPaused(false);
    void fetch(`/api/walks/${walk.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pausedS: total }),
    });
  }, [walk.id, flyers, pausedS]);

  /**
   * Das Abschluss-Sheet geht sofort auf; der frische Stand wird nachgereicht.
   * Auf das Netz zu warten wäre falsch — gerade im Funkloch am Ende eines
   * Laufs passierte beim Tippen sonst minutenlang nichts.
   */
  const openFinish = () => {
    haptic(9);
    setFinishing(true);
    setSyncing(true);
    void tracker
      .flush()
      .then(() => onReload())
      .catch(() => null)
      .then((fresh) => {
        if (fresh) setCurrent(fresh);
        setSyncing(false);
      });
  };

  const statusOverrides = useMemo(
    () =>
      Object.fromEntries(
        tracker.detections.map((d) => [String(d.segmentId), d.status]),
      ),
    [tracker.detections],
  );

  const houses = useMemo(() => {
    const byId = new Map(current.segments.map((s) => [s.id, s.houseCount]));
    return tracker.detections
      .filter((d) => d.status === "done")
      .reduce((n, d) => n + (byId.get(d.segmentId) ?? 0), 0);
  }, [tracker.detections, current.segments]);

  const route = walk.route?.coordinates;
  // Nur beim Öffnen auf die Route zoomen, danach gehört die Kamera dem Nutzer.
  const [fitTo] = useState<LngLat[] | null>(
    route && route.length > 1 ? route : null,
  );

  return (
    <main className="absolute inset-0">
      <MapView
        basemap="hybrid"
        dark={dark}
        controlsRef={controls}
        selectedId={selectedId}
        onSelect={setSelectedId}
        track={track}
        route={route}
        userPosition={tracker.position}
        follow={!paused}
        statusOverrides={statusOverrides}
        fitTo={fitTo}
      />

      <WalkHud
        title={walk.district?.name ?? "Freier Lauf"}
        elapsedS={elapsedS}
        distanceM={Math.max(tracker.distanceM, walk.distanceM)}
        houses={houses}
        houseTarget={walk.district?.houseCount ?? null}
        gps={{ accuracyM: tracker.accuracyM, error: tracker.error }}
        pending={tracker.pending}
        paused={paused}
        onPause={togglePause}
        onFinish={openFinish}
      />

      <div
        className="material absolute inset-x-0 bottom-0 z-20 px-4 pt-3"
        style={{
          paddingBottom: "calc(4.75rem + var(--spacing-safe-bottom))",
          boxShadow: "0 -0.5px 0 var(--separator)",
        }}
      >
        <FlyerCounter value={flyers} onChange={setFlyers} />
      </div>

      <SegmentSheet
        segmentId={selectedId}
        onClose={() => setSelectedId(null)}
        onStatusChange={(id, status) => controls.current?.setSegmentStatus(id, status)}
      />

      <FinishSheet
        open={finishing}
        walk={current}
        syncing={syncing}
        elapsedS={elapsedS}
        counted={flyers}
        onClose={() => setFinishing(false)}
        onFinished={onFinished}
      />
    </main>
  );
}
