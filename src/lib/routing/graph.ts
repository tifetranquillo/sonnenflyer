import { haversineM, type LngLat } from "@/lib/geo";

/**
 * Straßengraph eines Reviers: Knoten sind Kreuzungen, Kanten sind Abschnitte.
 * Die Endpunkte der OSM-Abschnitte liegen nicht bitgenau aufeinander, deshalb
 * werden sie mit einer Toleranz zu Knoten zusammengefasst.
 */
const NODE_TOLERANCE_M = 18;

export type GraphSegment = {
  id: number;
  geometry: LngLat[];
  lengthM: number;
};

export type Edge = {
  segmentId: number;
  a: number;
  b: number;
  lengthM: number;
  geometry: LngLat[];
  /** Muss abgedeckt werden. Verbindungswege sind nur Mittel zum Zweck. */
  required: boolean;
};

export type Graph = {
  nodes: LngLat[];
  edges: Edge[];
  /** Kanten-Indizes je Knoten. */
  adjacency: number[][];
};

/**
 * `required` sind die Abschnitte des Reviers, `connectors` die Straßen
 * dazwischen. Ohne letztere zerfällt der Graph in Einzelkanten, weil ein
 * Revier nur Abschnitte mit Haushalten enthält.
 */
export function buildGraph(required: GraphSegment[], connectors: GraphSegment[] = []): Graph {
  const nodes: LngLat[] = [];
  const buckets = new Map<string, number[]>();
  const cell = NODE_TOLERANCE_M / 111_320;

  const nodeAt = (p: LngLat): number => {
    const cx = Math.round(p[0] / cell);
    const cy = Math.round(p[1] / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const i of buckets.get(`${cx + dx}:${cy + dy}`) ?? []) {
          if (haversineM(nodes[i], p) <= NODE_TOLERANCE_M) return i;
        }
      }
    }
    const idx = nodes.length;
    nodes.push(p);
    const key = `${cx}:${cy}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(idx);
    else buckets.set(key, [idx]);
    return idx;
  };

  const edges: Edge[] = [];
  const taken = new Set<number>();

  const add = (s: GraphSegment, isRequired: boolean) => {
    if (s.geometry.length < 2 || taken.has(s.id)) return;
    taken.add(s.id);
    edges.push({
      segmentId: s.id,
      a: nodeAt(s.geometry[0]),
      b: nodeAt(s.geometry[s.geometry.length - 1]),
      lengthM: Math.max(1, s.lengthM),
      geometry: s.geometry,
      required: isRequired,
    });
  };

  for (const s of required) add(s, true);
  for (const s of connectors) add(s, false);

  const adjacency: number[][] = nodes.map(() => []);
  edges.forEach((edge, i) => {
    adjacency[edge.a].push(i);
    if (edge.b !== edge.a) adjacency[edge.b].push(i);
  });

  return { nodes, edges, adjacency };
}

export type Component = { nodes: number[]; edges: number[] };

/**
 * Zusammenhängende Teilnetze. Reviere sind nicht immer durchgehend
 * verbunden — dann wird zwischen den Teilen umgesetzt.
 */
export function components(graph: Graph, allowed?: Set<number>): Component[] {
  const seen = new Array(graph.nodes.length).fill(false);
  const result: Component[] = [];
  const usable = (ei: number) => allowed === undefined || allowed.has(ei);

  for (let start = 0; start < graph.nodes.length; start++) {
    if (seen[start]) continue;
    const nodes: number[] = [];
    const edges = new Set<number>();
    const stack = [start];
    seen[start] = true;

    while (stack.length) {
      const node = stack.pop()!;
      nodes.push(node);
      for (const ei of graph.adjacency[node]) {
        if (!usable(ei)) continue;
        edges.add(ei);
        const edge = graph.edges[ei];
        const other = edge.a === node ? edge.b : edge.a;
        if (!seen[other]) {
          seen[other] = true;
          stack.push(other);
        }
      }
    }

    if (edges.size > 0) result.push({ nodes, edges: [...edges] });
  }

  return result;
}

/**
 * Kürzeste Wege ab einem Knoten. Reviere haben einige Dutzend Knoten, dort
 * ist der lineare Scan schneller als ein Heap — und deutlich lesbarer.
 */
export function shortestPaths(graph: Graph, source: number) {
  return shortestPathsFrom(graph, [source]);
}

/**
 * Kürzeste Wege ab mehreren Startknoten gleichzeitig — so findet man den
 * günstigsten Übergang zwischen zwei Teilen des Reviers in einem Durchlauf.
 */
export function shortestPathsFrom(graph: Graph, sources: number[]) {
  const n = graph.nodes.length;
  const dist = new Array<number>(n).fill(Infinity);
  const prevEdge = new Array<number>(n).fill(-1);
  const done = new Array<boolean>(n).fill(false);
  for (const s of sources) dist[s] = 0;

  for (;;) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!done[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u === -1) break;
    done[u] = true;

    for (const ei of graph.adjacency[u]) {
      const edge = graph.edges[ei];
      const v = edge.a === u ? edge.b : edge.a;
      const d = dist[u] + edge.lengthM;
      if (d < dist[v]) {
        dist[v] = d;
        prevEdge[v] = ei;
      }
    }
  }

  return { dist, prevEdge };
}
