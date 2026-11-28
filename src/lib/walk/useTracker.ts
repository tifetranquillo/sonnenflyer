"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LngLat } from "@/lib/geo";
import type { Detection, RawPoint } from "./detect";

/** Takt, in dem gepufferte Punkte zum Server gehen. */
const FLUSH_MS = 15_000;

const queueKey = (walkId: number) => `sonnenflyer.walk.${walkId}.queue`;

function readQueue(walkId: number): RawPoint[] {
  try {
    const raw = localStorage.getItem(queueKey(walkId));
    return raw ? (JSON.parse(raw) as RawPoint[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(walkId: number, points: RawPoint[]) {
  try {
    localStorage.setItem(queueKey(walkId), JSON.stringify(points.slice(-2000)));
  } catch {
    // Vollen Speicher ignorieren: der Lauf ist wichtiger als die Queue.
  }
}

export type TrackerState = {
  position: LngLat | null;
  accuracyM: number | null;
  /** Noch nicht gesendete Punkte. */
  pending: number;
  detections: Detection[];
  distanceM: number;
  error: string | null;
};

/**
 * Zeichnet den Lauf auf. Punkte landen zuerst in einer Queue im
 * `localStorage` und gehen im Takt zum Server — fällt die Verbindung im
 * Wohngebiet aus, geht nichts verloren.
 */
export function useTracker(walkId: number | null, paused: boolean) {
  const [state, setState] = useState<TrackerState>({
    position: null,
    accuracyM: null,
    pending: 0,
    detections: [],
    distanceM: 0,
    error: null,
  });

  const queue = useRef<RawPoint[]>([]);
  const sending = useRef(false);
  const counter = useRef<number | null>(null);

  const flush = useCallback(async () => {
    if (walkId === null || sending.current) return;
    // Kopie: während der Anfrage dürfen weitere Punkte dazukommen.
    const points = [...queue.current];
    if (points.length === 0 && counter.current === null) return;

    sending.current = true;
    try {
      const res = await fetch(`/api/walks/${walkId}/points`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          points,
          ...(counter.current !== null ? { flyersCounted: counter.current } : {}),
        }),
      });
      if (!res.ok) return;

      const data = (await res.json()) as {
        distanceM: number;
        detections: Detection[];
      };

      // Erst nach bestätigtem Empfang verwerfen.
      queue.current = queue.current.slice(points.length);
      writeQueue(walkId, queue.current);
      counter.current = null;

      setState((s) => ({
        ...s,
        pending: queue.current.length,
        distanceM: data.distanceM,
        detections: data.detections,
        error: null,
      }));
    } catch {
      setState((s) => ({ ...s, error: "Offline — Punkte warten" }));
    } finally {
      sending.current = false;
    }
  }, [walkId]);

  /** Flyer-Zähler mit dem nächsten Takt mitsenden. */
  const reportCounter = useCallback((value: number) => {
    counter.current = value;
  }, []);

  useEffect(() => {
    if (walkId === null) return;
    queue.current = readQueue(walkId);
    setState((s) => ({ ...s, pending: queue.current.length }));
  }, [walkId]);

  useEffect(() => {
    if (walkId === null || paused) return;

    if (!("geolocation" in navigator)) {
      setState((s) => ({ ...s, error: "Kein GPS in diesem Browser" }));
      return;
    }

    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        const point: RawPoint = {
          lng: pos.coords.longitude,
          lat: pos.coords.latitude,
          accuracy: pos.coords.accuracy,
          // Der Zeitstempel macht das Senden wiederholbar.
          t: pos.timestamp || Date.now(),
        };
        queue.current.push(point);
        writeQueue(walkId, queue.current);
        setState((s) => ({
          ...s,
          position: [point.lng, point.lat],
          accuracyM: Math.round(pos.coords.accuracy),
          pending: queue.current.length,
        }));
      },
      (err) => {
        setState((s) => ({
          ...s,
          error:
            err.code === err.PERMISSION_DENIED
              ? "Standort nicht freigegeben"
              : "Kein GPS-Signal",
        }));
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20_000 },
    );

    const timer = setInterval(() => void flush(), FLUSH_MS);

    // Sobald das Netz zurück ist, nicht auf den nächsten Takt warten: nach
    // einem Funkloch sollen die Punkte sofort raus, solange die Seite lebt.
    const onOnline = () => void flush();
    window.addEventListener("online", onOnline);
    // Dasselbe beim Zurückschalten aus dem Hintergrund — iOS friert dort
    // Timer ein, und der Lauf soll den Takt nicht verlieren.
    const onVisible = () => {
      if (document.visibilityState === "visible") void flush();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [walkId, paused, flush]);

  return { ...state, flush, reportCounter };
}
