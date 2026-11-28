import { centroid, polygonAreaM2, type LngLat } from "@/lib/geo";
import { IGNORED_BUILDINGS } from "@/lib/scoring/weights";
import { isNode, isWay, type OsmElement, type OsmTags } from "./types";

export type AddressRecord = {
  center: LngLat;
  street: string | null;
  housenumbers: string[];
  city: string | null;
  postcode: string | null;
};

export type BuildingRecord = {
  center: LngLat;
  areaM2: number;
  type: string;
  levels: number | null;
  roofShape: string | null;
};

export type LanduseRecord = {
  kind: string;
  ring: LngLat[];
};

export function collectBuildings(elements: OsmElement[]): {
  buildings: BuildingRecord[];
  addresses: AddressRecord[];
} {
  const buildings: BuildingRecord[] = [];
  const addresses: AddressRecord[] = [];

  for (const el of elements) {
    const tags = el.tags ?? {};

    if (isNode(el)) {
      pushAddress(addresses, [el.lon, el.lat], tags);
      continue;
    }

    if (!isWay(el) || !tags.building) continue;
    const geom = el.geometry;
    if (!geom || geom.length < 3) continue;

    // Adressen an Nebengebäuden zählen trotzdem — nur die Bebauungs-
    // Kennzahlen sollen sie nicht verzerren.
    if (IGNORED_BUILDINGS.has(tags.building)) {
      pushAddress(addresses, centroid(geom.map((g) => [g.lon, g.lat])), tags);
      continue;
    }

    const ring: LngLat[] = geom.map((g) => [g.lon, g.lat]);
    const center = centroid(ring);

    buildings.push({
      center,
      areaM2: Math.round(polygonAreaM2(ring)),
      type: tags.building,
      levels: parseLevels(tags["building:levels"]),
      roofShape: tags["roof:shape"] ?? null,
    });

    pushAddress(addresses, center, tags);
  }

  return { buildings, addresses };
}

function pushAddress(target: AddressRecord[], center: LngLat, tags: OsmTags) {
  if (!tags["addr:housenumber"]) return;
  target.push({
    center,
    street: tags["addr:street"] ?? null,
    housenumbers: splitHousenumbers(tags["addr:housenumber"]),
    city: tags["addr:city"] ?? null,
    postcode: tags["addr:postcode"] ?? null,
  });
}

export function collectLanduse(elements: OsmElement[]): LanduseRecord[] {
  const result: LanduseRecord[] = [];
  for (const el of elements) {
    if (!isWay(el)) continue;
    const kind = el.tags?.landuse;
    const geom = el.geometry;
    if (!kind || !geom || geom.length < 3) continue;
    result.push({ kind, ring: geom.map((g) => [g.lon, g.lat]) });
  }
  return result;
}

/** "12a;14" oder "12-14" zählen als mehrere Haushalte. */
function splitHousenumbers(raw: string): string[] {
  const parts = raw
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const expanded: string[] = [];
  for (const part of parts) {
    const range = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const from = Number(range[1]);
      const to = Number(range[2]);
      if (to > from && to - from <= 40) {
        const step = (to - from) % 2 === 0 ? 2 : 1;
        for (let n = from; n <= to; n += step) expanded.push(String(n));
        continue;
      }
    }
    expanded.push(part);
  }
  return expanded;
}

function parseLevels(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number.parseFloat(raw.replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < 50 ? n : null;
}
