import type { StyleSpecification } from "maplibre-gl";

export type BaseMap = "streets" | "satellite" | "hybrid";

export const BASEMAP_OPTIONS: { value: BaseMap; label: string }[] = [
  { value: "streets", label: "Karte" },
  { value: "satellite", label: "Satellit" },
  { value: "hybrid", label: "Hybrid" },
];

const KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY;

const MAPTILER_STYLES: Record<BaseMap, string> = {
  streets: "streets-v2",
  satellite: "satellite",
  hybrid: "hybrid",
};

const OSM_ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a>';

/**
 * Ohne MapTiler-Key fällt die App auf freie Raster-Tiles zurück, damit sie
 * sofort benutzbar ist. Mit Key gibt es Vektor-Tiles mit Dark Mode.
 */
/** Stabiler Bezeichner, um einen bereits angewandten Stil zu erkennen. */
export function styleKey(basemap: BaseMap, dark: boolean): string {
  return `${basemap}:${basemap === "streets" && dark ? "dark" : "light"}:${KEY ? "maptiler" : "fallback"}`;
}

export function styleFor(basemap: BaseMap, dark: boolean): string | StyleSpecification {
  if (KEY) {
    const name =
      basemap === "streets" && dark ? "streets-v2-dark" : MAPTILER_STYLES[basemap];
    return `https://api.maptiler.com/maps/${name}/style.json?key=${KEY}`;
  }
  return fallbackStyle(basemap);
}

export const hasMapKey = Boolean(KEY);

function fallbackStyle(basemap: BaseMap): StyleSpecification {
  const imagery = {
    tiles: [
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    ],
    attribution: "© Esri, Maxar, Earthstar Geographics",
  };
  const streets = {
    tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
    attribution: OSM_ATTRIBUTION,
  };

  const sources: StyleSpecification["sources"] = {};
  const layers: StyleSpecification["layers"] = [];

  if (basemap === "streets") {
    sources.streets = { type: "raster", tileSize: 256, maxzoom: 19, ...streets };
    layers.push({ id: "streets", type: "raster", source: "streets" });
  } else {
    sources.imagery = { type: "raster", tileSize: 256, maxzoom: 19, ...imagery };
    layers.push({ id: "imagery", type: "raster", source: "imagery" });

    if (basemap === "hybrid") {
      sources.labels = {
        type: "raster",
        tileSize: 256,
        maxzoom: 19,
        tiles: ["https://tiles.stadiamaps.com/tiles/stamen_toner_labels/{z}/{x}/{y}.png"],
        attribution: `${OSM_ATTRIBUTION}, © Stadia Maps`,
      };
      layers.push({ id: "labels", type: "raster", source: "labels" });
    }
  }

  return { version: 8, sources, layers };
}
