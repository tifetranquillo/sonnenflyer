"use client";

import maplibregl, { type Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { STATUS_COLORS } from "@/lib/config";
import type { LngLat } from "@/lib/geo";
import { styleFor } from "@/lib/map/styles";
import { TUNING } from "@/lib/scoring";
import type { ReportSegment } from "@/lib/reports/detail";

/**
 * Kartenbild eines abgeschlossenen Laufs: die gelaufenen Abschnitte und der
 * aufgezeichnete Weg. Die Geometrien kommen als Prop — anders als `MapView`
 * fragt diese Karte nichts nach, damit ein Bericht in sich geschlossen ist.
 *
 * Mit `snapshot` wird die Karte nach dem Zeichnen durch ein PNG ersetzt. Das
 * braucht der PDF-Druck: ein WebGL-Canvas landet im Ausdruck sonst leer.
 */
export function ReportMap({
  segments,
  track,
  snapshot = false,
  interactive = true,
  className = "",
  onReady,
}: {
  segments: ReportSegment[];
  track: LngLat[];
  snapshot?: boolean;
  interactive?: boolean;
  className?: string;
  onReady?: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const data = useRef({ segments, track });
  data.current = { segments, track };

  useEffect(() => {
    if (!container.current || map.current) return;

    const points: LngLat[] = [
      ...data.current.segments.flatMap((s) => s.geometry),
      ...data.current.track,
    ];
    if (points.length === 0) {
      onReady?.();
      return;
    }

    const bounds = new maplibregl.LngLatBounds(points[0], points[0]);
    for (const p of points) bounds.extend(p);

    const m = new maplibregl.Map({
      container: container.current,
      style: styleFor("hybrid", false),
      bounds,
      fitBoundsOptions: { padding: 34 },
      attributionControl: { compact: !snapshot },
      interactive,
      dragRotate: false,
      pitchWithRotate: false,
      // Ohne preserveDrawingBuffer liefert toDataURL() ein leeres Bild.
      canvasContextAttributes: { preserveDrawingBuffer: snapshot },
    });
    map.current = m;

    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __sfMap?: MlMap }).__sfMap = m;
    }

    m.on("load", () => {
      m.addSource("walked", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: data.current.segments.map((s) => ({
            type: "Feature",
            properties: {
              done: s.coveredPct >= TUNING.gpsDonePct ? 1 : 0,
            },
            geometry: { type: "LineString", coordinates: s.geometry },
          })),
        },
      });
      m.addSource("track", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features:
            data.current.track.length > 1
              ? [
                  {
                    type: "Feature",
                    properties: {},
                    geometry: { type: "LineString", coordinates: data.current.track },
                  },
                ]
              : [],
        },
      });

      m.addLayer({
        id: "walked-casing",
        type: "line",
        source: "walked",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#ffffff",
          "line-opacity": 0.95,
          "line-width": ["interpolate", ["linear"], ["zoom"], 12, 6, 17, 14],
        },
      });
      m.addLayer({
        id: "walked-line",
        type: "line",
        source: "walked",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": [
            "case",
            ["==", ["get", "done"], 1],
            STATUS_COLORS.done,
            STATUS_COLORS.partial,
          ],
          "line-width": ["interpolate", ["linear"], ["zoom"], 12, 3, 17, 8],
        },
      });
      m.addLayer({
        id: "track-line",
        type: "line",
        source: "track",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#0a84ff",
          "line-width": ["interpolate", ["linear"], ["zoom"], 12, 2, 17, 4],
          "line-opacity": 0.85,
          "line-dasharray": [2.5, 1.6],
        },
      });

      m.once("idle", () => {
        if (snapshot) setImage(m.getCanvas().toDataURL("image/png"));
        onReady?.();
      });
    });

    return () => {
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={`sf-map-embedded relative overflow-hidden ${className}`}>
      <div
        ref={container}
        className="absolute inset-0 h-full w-full"
        style={{ visibility: image ? "hidden" : "visible" }}
      />
      {image && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={image}
          alt="Karte des Laufs"
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
    </div>
  );
}
