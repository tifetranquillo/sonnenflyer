import { createWriteStream, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createOSMStream } from "osm-pbf-parser-node";
import { AREA } from "@/lib/areas";
import { inBbox, type Bbox, type OsmNode, type OsmTags, type OsmWay } from "./types";

/**
 * Der Auszug kommt aus dem konfigurierten Gebiet (siehe `src/lib/areas.ts`).
 * Ein Download von ~100 MB ersetzt tausende Overpass-Anfragen und macht den
 * Import wiederholbar, offline-fähig und schnell.
 */
export const PBF_URL = AREA.pbfUrl;

export const PBF_FILE = AREA.pbfFile;

/** Nach dieser Zeit gilt der Auszug als veraltet. */
const MAX_AGE_DAYS = 14;

export async function ensurePbf(
  file = PBF_FILE,
  url = PBF_URL,
  onProgress?: (msg: string) => void,
): Promise<string> {
  if (existsSync(file)) {
    const ageDays = (Date.now() - statSync(file).mtimeMs) / 86_400_000;
    const sizeMb = statSync(file).size / 1024 / 1024;
    if (ageDays < MAX_AGE_DAYS && sizeMb > 1) {
      onProgress?.(
        `vorhandener Auszug wird genutzt (${sizeMb.toFixed(0)} MB, ${ageDays.toFixed(0)} Tage alt)`,
      );
      return file;
    }
    onProgress?.("Auszug ist veraltet, wird neu geladen");
  }

  mkdirSync(dirname(file), { recursive: true });

  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download fehlgeschlagen: ${res.status}`);

  const total = Number(res.headers.get("content-length") ?? 0);
  let loaded = 0;
  let lastReport = 0;

  const source = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
  source.on("data", (chunk: Buffer) => {
    loaded += chunk.length;
    if (loaded - lastReport > 10 * 1024 * 1024) {
      lastReport = loaded;
      const mb = (loaded / 1024 / 1024).toFixed(0);
      onProgress?.(
        total
          ? `${mb} / ${(total / 1024 / 1024).toFixed(0)} MB (${Math.round((loaded / total) * 100)} %)`
          : `${mb} MB`,
      );
    }
  });

  // Erst in eine Teil-Datei schreiben, damit ein Abbruch keinen halben
  // Auszug zurücklässt, der beim nächsten Lauf als gültig gilt.
  const partial = `${file}.part`;
  await pipeline(source, createWriteStream(partial));
  const { rename } = await import("node:fs/promises");
  await rename(partial, file);

  return file;
}

export type Extraction = {
  streetWays: OsmWay[];
  buildingWays: OsmWay[];
  addressNodes: OsmNode[];
  landuseWays: OsmWay[];
  /** Wie viele Straßen-Ways je Knoten — daraus erkennt segmentize() Kreuzungen. */
  highwayNodeUse: Map<number, number>;
  stats: { nodesInBox: number; waysSeen: number };
};

type PbfItem =
  | { type: "node"; id: number; lat: number; lon: number; tags?: OsmTags }
  | { type: "way"; id: number; refs: number[]; tags?: OsmTags }
  | { type: "relation" }
  | Record<string, unknown>;

/**
 * Speichert Knoten-Koordinaten kompakt: eine Map auf Indizes plus zwei
 * Zahlen-Arrays. Ein Objekt pro Knoten wäre bei Millionen Knoten zu teuer.
 */
class NodeStore {
  private index = new Map<number, number>();
  private lon: number[] = [];
  private lat: number[] = [];

  add(id: number, lon: number, lat: number) {
    this.index.set(id, this.lon.length);
    this.lon.push(lon);
    this.lat.push(lat);
  }

  get(id: number): { lat: number; lon: number } | undefined {
    const i = this.index.get(id);
    return i === undefined ? undefined : { lon: this.lon[i], lat: this.lat[i] };
  }

  get size() {
    return this.index.size;
  }
}

const LANDUSE_KINDS = new Set([
  "residential",
  "industrial",
  "retail",
  "commercial",
  "farmyard",
]);

/**
 * Ein Durchlauf durch den PBF-Auszug. Knoten stehen darin vor den Wegen,
 * deshalb lassen sich die Geometrien direkt beim Lesen auflösen.
 */
export async function extract(
  file: string,
  box: Bbox,
  walkableHighways: Set<string>,
  onProgress?: (msg: string) => void,
): Promise<Extraction> {
  const nodes = new NodeStore();
  /** Wie viele Straßen-Ways einen Knoten nutzen — das erkennt Kreuzungen. */
  const highwayNodeUse = new Map<number, number>();

  const streetWays: OsmWay[] = [];
  const buildingWays: OsmWay[] = [];
  const addressNodes: OsmNode[] = [];
  const landuseWays: OsmWay[] = [];

  let waysSeen = 0;
  let counter = 0;

  for await (const raw of createOSMStream(file, { withTags: true, withInfo: false })) {
    const item = raw as PbfItem;

    if (++counter % 2_000_000 === 0) {
      onProgress?.(`${(counter / 1_000_000).toFixed(0)} Mio. Objekte gelesen`);
    }

    if (item.type === "node") {
      const node = item as Extract<PbfItem, { type: "node" }>;
      if (!inBbox(box, node.lat, node.lon)) continue;
      nodes.add(node.id, node.lon, node.lat);
      if (node.tags?.["addr:housenumber"]) {
        addressNodes.push({
          type: "node",
          id: node.id,
          lat: node.lat,
          lon: node.lon,
          tags: node.tags,
        });
      }
      continue;
    }

    if (item.type !== "way") continue;
    const way = item as Extract<PbfItem, { type: "way" }>;
    const tags = way.tags;
    if (!tags) continue;
    waysSeen++;

    if (tags.highway) {
      if (
        tags.name &&
        walkableHighways.has(tags.highway) &&
        tags.area !== "yes" &&
        !/^(private|no)$/.test(tags.access ?? "")
      ) {
        const resolved = resolve(way, nodes);
        if (resolved) {
          streetWays.push(resolved);
          // Nur benannte, beflyerbare Straßen zählen für die
          // Kreuzungserkennung. Würde jeder Fuß- und Feldweg mitzählen,
          // zerfielen die Abschnitte in unbrauchbar kleine Stücke.
          for (const ref of way.refs) {
            highwayNodeUse.set(ref, (highwayNodeUse.get(ref) ?? 0) + 1);
          }
        }
      }
      continue;
    }

    if (tags.building) {
      const resolved = resolve(way, nodes);
      if (resolved && resolved.geometry.length >= 3) buildingWays.push(resolved);
      continue;
    }

    if (tags.landuse && LANDUSE_KINDS.has(tags.landuse)) {
      const resolved = resolve(way, nodes);
      if (resolved && resolved.geometry.length >= 3) landuseWays.push(resolved);
    }
  }

  return {
    streetWays,
    buildingWays,
    addressNodes,
    landuseWays,
    highwayNodeUse,
    stats: { nodesInBox: nodes.size, waysSeen },
  };
}

/** Nur vollständig auflösbare Wege übernehmen — Teilgeometrien verfälschen. */
function resolve(
  way: { id: number; refs: number[]; tags?: OsmTags },
  nodes: NodeStore,
): OsmWay | null {
  const geometry: { lat: number; lon: number }[] = [];
  for (const ref of way.refs) {
    const coord = nodes.get(ref);
    if (!coord) return null;
    geometry.push(coord);
  }
  if (geometry.length < 2) return null;
  return { type: "way", id: way.id, nodes: way.refs, geometry, tags: way.tags };
}
