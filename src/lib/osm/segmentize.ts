import { bbox, lineLengthM, lineMidpoint, type LngLat } from "@/lib/geo";
import type { OsmWay } from "./types";

export type RawSegment = {
  osmWayId: number;
  idx: number;
  name: string;
  highway: string;
  geometry: LngLat[];
  nodeIds: number[];
  lengthM: number;
  center: LngLat;
  box: { minLng: number; minLat: number; maxLng: number; maxLat: number };
};

/**
 * Oberhalb dieser Länge wird ein Abschnitt zusätzlich geteilt, damit ein
 * Teilstück zu Fuß in einem Rutsch machbar bleibt.
 */
const MAX_SEGMENT_M = 500;

/**
 * Teilt OSM-Ways an echten Kreuzungen auf: an jedem Knoten, der von mehr als
 * einem Way genutzt wird. Lange Abschnitte ohne Kreuzung werden zusätzlich
 * gestückelt, damit ein Teilstück zu Fuß in einem Rutsch machbar bleibt.
 */
export function segmentize(
  ways: OsmWay[],
  /**
   * Knoten-Nutzung über *alle* Straßen hinweg, auch unbenannte Wege. Fehlt
   * sie, wird sie nur aus den übergebenen Ways gebildet — dann werden
   * Kreuzungen mit Feld- und Fußwegen nicht erkannt.
   */
  nodeUse?: Map<number, number>,
): RawSegment[] {
  if (!nodeUse) {
    nodeUse = new Map<number, number>();
    for (const way of ways) {
      for (const id of way.nodes ?? []) {
        nodeUse.set(id, (nodeUse.get(id) ?? 0) + 1);
      }
    }
  }

  const segments: RawSegment[] = [];

  for (const way of ways) {
    const nodes = way.nodes ?? [];
    const geom = way.geometry ?? [];
    const name = way.tags?.name;
    const highway = way.tags?.highway;
    if (!name || !highway || geom.length < 2 || nodes.length !== geom.length) continue;

    const coords: LngLat[] = geom.map((g) => [g.lon, g.lat]);

    const cuts = new Set<number>([0, coords.length - 1]);
    for (let i = 1; i < nodes.length - 1; i++) {
      if ((nodeUse.get(nodes[i]) ?? 0) > 1) cuts.add(i);
    }

    const ordered = [...cuts].sort((a, b) => a - b);
    const pieces: [number, number][] = [];
    for (let i = 1; i < ordered.length; i++) pieces.push([ordered[i - 1], ordered[i]]);

    let idx = 0;
    for (const [from, to] of pieces) {
      for (const [a, b] of splitLong(coords, from, to)) {
        const line = coords.slice(a, b + 1);
        if (line.length < 2) continue;
        const lengthM = Math.round(lineLengthM(line));
        if (lengthM < 10) continue;

        segments.push({
          osmWayId: way.id,
          idx: idx++,
          name,
          highway,
          geometry: line,
          nodeIds: nodes.slice(a, b + 1),
          lengthM,
          center: lineMidpoint(line),
          box: bbox(line),
        });
      }
    }
  }

  return segments;
}

function splitLong(coords: LngLat[], from: number, to: number): [number, number][] {
  const total = lineLengthM(coords.slice(from, to + 1));
  if (total <= MAX_SEGMENT_M) return [[from, to]];

  const parts = Math.ceil(total / MAX_SEGMENT_M);
  const target = total / parts;
  const result: [number, number][] = [];

  let start = from;
  let walked = 0;
  for (let i = from + 1; i <= to; i++) {
    walked += lineLengthM([coords[i - 1], coords[i]]);
    if (walked >= target && i < to) {
      result.push([start, i]);
      start = i;
      walked = 0;
    }
  }
  result.push([start, to]);
  return result;
}
