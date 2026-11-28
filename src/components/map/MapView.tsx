"use client";

import { useCallback, useEffect, useRef } from "react";
import maplibregl, { type Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { AREA, openLineColor, STATUS_COLORS } from "@/lib/config";
import type { LngLat } from "@/lib/geo";
import { styleFor, styleKey, type BaseMap } from "@/lib/map/styles";

const SEGMENT_SOURCE = "segments";
const TRACK_SOURCE = "track";
const ROUTE_SOURCE = "route";

/**
 * Imperativer Zugriff auf die Karte. MapLibre legt die Daten einer
 * GeoJSON-Source nicht mehr offen, deshalb hält die Komponente sie selbst
 * und bietet gezielte Operationen darauf an.
 */
export type MapControls = {
  /** Färbt einen Abschnitt sofort um, ohne neu zu laden. */
  setSegmentStatus: (id: number, status: string) => void;
  reload: () => void;
};

type Props = {
  basemap: BaseMap;
  dark: boolean;
  controlsRef?: React.MutableRefObject<MapControls | null>;
  /** Score-Heatmap statt Status-Farben. */
  showScore?: boolean;
  onSelect?: (segmentId: number) => void;
  selectedId?: number | null;
  /** Der zurückgelegte Weg. */
  track?: LngLat[];
  /** Der geplante Rundkurs. */
  route?: LngLat[];
  /** Aktueller Standort, als eigener Punkt gezeichnet. */
  userPosition?: LngLat | null;
  /** Karte dem Standort nachführen. */
  follow?: boolean;
  /** Status, der die geladenen Daten überschreibt — etwa die GPS-Erkennung. */
  statusOverrides?: Record<number, string>;
  /** Einmalig auf diese Punkte zoomen. */
  fitTo?: LngLat[] | null;
  onMapReady?: (map: MlMap) => void;
};

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export function MapView({
  basemap,
  dark,
  controlsRef,
  showScore = false,
  onSelect,
  selectedId = null,
  track,
  route,
  userPosition = null,
  follow = false,
  statusOverrides,
  fitTo = null,
  onMapReady,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const loadedData = useRef<GeoJSON.FeatureCollection>(EMPTY);
  const fetchToken = useRef(0);
  const appliedStyle = useRef<string | null>(null);
  /** Bereich, für den die Abschnitte bereits geladen sind. */
  const loadedArea = useRef<{
    west: number;
    south: number;
    east: number;
    north: number;
  } | null>(null);
  const userMarker = useRef<maplibregl.Marker | null>(null);
  const overrides = useRef<Record<string, string>>({});
  /** Letzter Stand der Linien, um sie nach einem Stilwechsel wiederherzustellen. */
  const lines = useRef<{ track?: LngLat[]; route?: LngLat[] }>({});

  /** Überschreibungen auf die geladenen Daten anwenden. */
  const applyOverrides = useCallback((data: GeoJSON.FeatureCollection) => {
    const map = overrides.current;
    if (Object.keys(map).length === 0) return data;
    for (const feature of data.features) {
      const id = feature.properties?.id;
      const next = map[String(id)];
      if (next && feature.properties) feature.properties.status = next;
    }
    return data;
  }, []);

  const loadSegments = useCallback(async () => {
    const m = map.current;
    if (!m) return;
    if (m.getZoom() < 11.5) {
      loadedData.current = EMPTY;
      loadedArea.current = null;
      (m.getSource(SEGMENT_SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(EMPTY);
      return;
    }

    const b = m.getBounds();
    const view = {
      west: b.getWest(),
      south: b.getSouth(),
      east: b.getEast(),
      north: b.getNorth(),
    };

    // Im Lauf-Modus folgt die Karte dem Standort — ohne diese Prüfung liefe
    // sekündlich eine Abfrage, die den Verbindungs-Vorrat des Browsers
    // aufbraucht und andere Aufrufe blockiert.
    const loaded = loadedArea.current;
    if (
      loaded &&
      view.west >= loaded.west &&
      view.east <= loaded.east &&
      view.south >= loaded.south &&
      view.north <= loaded.north
    ) {
      return;
    }

    // Mit Rand laden, damit kleine Verschiebungen nichts auslösen.
    const padX = (view.east - view.west) * 0.4;
    const padY = (view.north - view.south) * 0.4;
    const area = {
      west: view.west - padX,
      east: view.east + padX,
      south: view.south - padY,
      north: view.north + padY,
    };
    const bbox = [area.west, area.south, area.east, area.north].join(",");
    const token = ++fetchToken.current;

    const res = await fetch(`/api/segments?bbox=${bbox}`);
    if (!res.ok || token !== fetchToken.current) return;

    const data = applyOverrides((await res.json()) as GeoJSON.FeatureCollection);
    loadedData.current = data;
    loadedArea.current = area;
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __sfSegments?: number }).__sfSegments = data.features.length;
    }
    (m.getSource(SEGMENT_SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(data);
  }, [applyOverrides]);

  const addLayers = useCallback(
    (m: MlMap) => {
      if (!m.getSource(SEGMENT_SOURCE)) {
        m.addSource(SEGMENT_SOURCE, { type: "geojson", data: loadedData.current });
      }
      if (!m.getSource(TRACK_SOURCE)) {
        m.addSource(TRACK_SOURCE, { type: "geojson", data: EMPTY });
      }
      if (!m.getSource(ROUTE_SOURCE)) {
        m.addSource(ROUTE_SOURCE, { type: "geojson", data: EMPTY });
      }

      // Die geplante Route liegt unter dem Abschnitts-Band: sie zeigt die
      // Reihenfolge, der Status bleibt obenauf lesbar.
      if (!m.getLayer("route-line")) {
        m.addLayer({
          id: "route-line",
          type: "line",
          source: ROUTE_SOURCE,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#5e5ce6",
            "line-width": ["interpolate", ["linear"], ["zoom"], 12, 8, 17, 24],
            "line-opacity": 0.45,
          },
        });
      }

      // Breite, unsichtbare Trefferfläche: Linien sind sonst zu schwer zu tippen.
      if (!m.getLayer("segments-hit")) {
        m.addLayer({
          id: "segments-hit",
          type: "line",
          source: SEGMENT_SOURCE,
          paint: { "line-width": 24, "line-opacity": 0, "line-color": "#000" },
        });
      }

      // Die Hülle trennt das Overlay optisch von den Straßen der Grundkarte.
      // Ohne sie verschwinden graue "Offen"-Linien in der grauen Karte.
      if (!m.getLayer("segments-casing")) {
        m.addLayer({
          id: "segments-casing",
          type: "line",
          source: SEGMENT_SOURCE,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": dark ? "#000000" : "#ffffff",
            "line-opacity": 0.92,
            "line-width": ["interpolate", ["linear"], ["zoom"], 12, 5, 17, 13],
          },
        });
      }

      if (!m.getLayer("segments-line")) {
        m.addLayer({
          id: "segments-line",
          type: "line",
          source: SEGMENT_SOURCE,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": statusColorExpression(dark),
            "line-width": ["interpolate", ["linear"], ["zoom"], 12, 2.5, 17, 7.5],
            "line-opacity": 1,
          },
        });
      }

      if (!m.getLayer("segments-selected")) {
        m.addLayer({
          id: "segments-selected",
          type: "line",
          source: SEGMENT_SOURCE,
          filter: ["==", ["get", "id"], -1],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": dark ? "#ffffff" : "#000000",
            "line-width": ["interpolate", ["linear"], ["zoom"], 12, 6, 17, 14],
            "line-opacity": 0.9,
            "line-blur": 0.4,
          },
        });
        m.moveLayer("segments-selected", "segments-line");
      }

      // Nach einem Stilwechsel sind die Sources neu und leer.
      setLine(m, TRACK_SOURCE, lines.current.track);
      setLine(m, ROUTE_SOURCE, lines.current.route);

      if (!m.getLayer("track-line")) {
        m.addLayer({
          id: "track-line",
          type: "line",
          source: TRACK_SOURCE,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#0a84ff",
            "line-width": ["interpolate", ["linear"], ["zoom"], 12, 3, 17, 6],
            "line-opacity": 0.9,
            "line-dasharray": [2.5, 1.4],
          },
        });
      }
    },
    [dark],
  );

  useEffect(() => {
    if (!controlsRef) return;
    controlsRef.current = {
      setSegmentStatus(id, status) {
        const data = loadedData.current;
        const feature = data.features.find((f) => f.properties?.id === id);
        if (!feature?.properties) return;
        feature.properties.status = status;
        (
          map.current?.getSource(SEGMENT_SOURCE) as maplibregl.GeoJSONSource | undefined
        )?.setData(data);
      },
      reload: () => void loadSegments(),
    };
  }, [controlsRef, loadSegments]);

  // Karte einmalig aufbauen.
  useEffect(() => {
    if (!container.current || map.current) return;

    const m = new maplibregl.Map({
      container: container.current,
      style: styleFor(basemap, dark),
      center: [AREA.view?.lng ?? AREA.lng, AREA.view?.lat ?? AREA.lat],
      zoom: AREA.view?.zoom ?? 14.5,
      attributionControl: { compact: true },
      // Kein Trägheits-Lockout: Gesten sollen jederzeit greifbar sein.
      dragRotate: false,
      pitchWithRotate: false,
      touchZoomRotate: true,
    });
    map.current = m;
    appliedStyle.current = styleKey(basemap, dark);

    // Zugriff für Diagnose-Skripte (scripts/shot.ts). Nur im Dev-Modus.
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __sfMap?: MlMap }).__sfMap = m;
    }

    m.addControl(new maplibregl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true },
      trackUserLocation: true,
    }), "bottom-right");

    const startEl = document.createElement("div");
    startEl.className = "sf-start-marker";
    startEl.title = AREA.name;
    new maplibregl.Marker({ element: startEl }).setLngLat([AREA.lng, AREA.lat]).addTo(m);

    m.on("load", () => {
      addLayers(m);
      void loadSegments();
      onMapReady?.(m);
    });

    m.on("moveend", () => void loadSegments());

    m.on("click", "segments-hit", (e) => {
      const id = e.features?.[0]?.properties?.id;
      if (typeof id === "number") onSelect?.(id);
    });

    m.on("mouseenter", "segments-hit", () => {
      m.getCanvas().style.cursor = "pointer";
    });
    m.on("mouseleave", "segments-hit", () => {
      m.getCanvas().style.cursor = "";
    });

    return () => {
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Stilwechsel: Kamera bleibt, Layer werden neu angelegt.
  useEffect(() => {
    const m = map.current;
    if (!m) return;

    const next = styleKey(basemap, dark);
    if (appliedStyle.current === next) return;

    const apply = () => {
      appliedStyle.current = next;
      m.setStyle(styleFor(basemap, dark), { diff: false });
      m.once("styledata", () => addLayers(m));
    };

    // Beim ersten Rendern steht der Dark-Mode noch nicht fest. Ist der Stil
    // dann noch nicht geladen, wird der Wechsel nachgeholt statt verworfen.
    if (m.isStyleLoaded()) apply();
    else m.once("styledata", apply);
  }, [basemap, dark, addLayers]);

  // Farbgebung zwischen Status und Score umschalten.
  useEffect(() => {
    const m = map.current;
    if (!m?.getLayer("segments-line")) return;
    m.setPaintProperty(
      "segments-line",
      "line-color",
      showScore ? scoreColorExpression() : statusColorExpression(dark),
    );
  }, [showScore, dark]);

  useEffect(() => {
    const m = map.current;
    if (!m?.getLayer("segments-selected")) return;
    m.setFilter("segments-selected", ["==", ["get", "id"], selectedId ?? -1]);
  }, [selectedId]);

  useEffect(() => {
    lines.current.track = track;
    setLine(map.current, TRACK_SOURCE, track);
  }, [track]);

  useEffect(() => {
    lines.current.route = route;
    setLine(map.current, ROUTE_SOURCE, route);
  }, [route]);

  // Live-Status der GPS-Erkennung, ohne die Abschnitte neu zu laden.
  useEffect(() => {
    overrides.current = statusOverrides ?? {};
    const m = map.current;
    if (!m?.getSource(SEGMENT_SOURCE)) return;
    const data = applyOverrides(loadedData.current);
    (m.getSource(SEGMENT_SOURCE) as maplibregl.GeoJSONSource).setData(data);
  }, [statusOverrides, applyOverrides]);

  useEffect(() => {
    const m = map.current;
    if (!m || !userPosition) return;

    if (!userMarker.current) {
      const el = document.createElement("div");
      el.className = "sf-user-marker";
      userMarker.current = new maplibregl.Marker({ element: el }).setLngLat(userPosition).addTo(m);
    } else {
      userMarker.current.setLngLat(userPosition);
    }

    if (!follow) return;

    // Nur nachführen, wenn der Standort den mittleren Bereich verlässt. Sonst
    // kröche die Karte bei jedem GPS-Punkt ein Stück und käme nie zur Ruhe.
    const p = m.project(userPosition);
    const { width, height } = m.getCanvas().getBoundingClientRect();
    const outside =
      p.x < width * 0.3 || p.x > width * 0.7 || p.y < height * 0.25 || p.y > height * 0.6;

    // easeTo statt flyTo: beim Gehen soll die Karte gleiten, nicht springen.
    if (outside) m.easeTo({ center: userPosition, duration: 900, essential: true });
  }, [userPosition, follow]);

  useEffect(() => {
    const m = map.current;
    if (!m || !fitTo || fitTo.length === 0) return;

    const b = new maplibregl.LngLatBounds(fitTo[0], fitTo[0]);
    for (const p of fitTo) b.extend(p);
    m.fitBounds(b, { padding: { top: 90, bottom: 190, left: 40, right: 40 }, duration: 800 });
  }, [fitTo]);

  // h-full/w-full statt nur inset-0: MapLibre setzt auf diesem Element
  // .maplibregl-map { position: relative } und überschreibt ein absolute,
  // wodurch inset-0 wirkungslos würde und der Container auf Höhe 0 fiele.
  return <div ref={container} className="absolute inset-0 h-full w-full" />;
}

function setLine(m: MlMap | null, source: string, coordinates?: LngLat[]) {
  const target = m?.getSource(source) as maplibregl.GeoJSONSource | undefined;
  if (!target) return;
  target.setData(
    coordinates && coordinates.length > 1
      ? {
          type: "FeatureCollection",
          features: [
            { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } },
          ],
        }
      : EMPTY,
  );
}

function statusColorExpression(dark: boolean): maplibregl.ExpressionSpecification {
  return [
    "match",
    ["get", "status"],
    "done",
    STATUS_COLORS.done,
    "partial",
    STATUS_COLORS.partial,
    "blocked",
    STATUS_COLORS.blocked,
    openLineColor(dark),
  ];
}

/** Score 0 → grau, 100 → sattes Grün. Dazwischen über Gelb/Orange. */
function scoreColorExpression(): maplibregl.ExpressionSpecification {
  return [
    "interpolate",
    ["linear"],
    ["get", "score"],
    0,
    "#8e8e93",
    30,
    "#ff453a",
    50,
    "#ff9f0a",
    70,
    "#ffd60a",
    85,
    "#30d158",
    100,
    "#00c853",
  ];
}

/** Reicht die Segment-Eigenschaften an die UI weiter, ohne erneut zu laden. */
export function segmentPropsFrom(
  collection: GeoJSON.FeatureCollection,
  id: number,
): Record<string, unknown> | null {
  const feature = collection.features.find((f) => f.properties?.id === id);
  return feature?.properties ?? null;
}
