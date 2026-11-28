import { haversineM, type LngLat } from "@/lib/geo";
import {
  buildGraph,
  components,
  shortestPaths,
  shortestPathsFrom,
  type Graph,
  type GraphSegment,
} from "./graph";

export type Traversal = {
  segmentId: number;
  /** Abschnitt wird gegen die gespeicherte Richtung gelaufen. */
  reversed: boolean;
  /** Zweiter oder weiterer Durchgang — hier ist nichts mehr zu verteilen. */
  repeat: boolean;
  /** Gehört zum Revier. Sonst ist es ein Verbindungsweg. */
  required: boolean;
  lengthM: number;
};

export type PlannedRoute = {
  traversals: Traversal[];
  /** Durchgehende Linie des Rundkurses. */
  coordinates: LngLat[];
  /** Gesamtstrecke einschließlich Verbindungs- und Doppelwegen. */
  totalM: number;
  /** Strecke auf Abschnitten, die zweimal gelaufen werden müssen. */
  repeatM: number;
  /** Strecke auf Straßen, die nicht zum Revier gehören. */
  connectorM: number;
  /** Luftlinien-Übergänge, wo das Straßennetz nicht weiterhilft. */
  transferM: number;
  /** Teile, zwischen denen umgesetzt werden muss. */
  parts: number;
  startAt: LngLat | null;
};

const EMPTY: PlannedRoute = {
  traversals: [],
  coordinates: [],
  totalM: 0,
  repeatM: 0,
  connectorM: 0,
  transferM: 0,
  parts: 0,
  startAt: null,
};

/** Obergrenze für das Matching ungerader Knoten — darüber wird es quadratisch teuer. */
const MAX_ODD_NODES = 300;

type Item = { edgeIdx: number; duplicate: boolean };
type Step = { item: Item; from: number };

/**
 * Rundkurs durch ein Revier, der jeden Pflicht-Abschnitt mindestens einmal
 * abdeckt (Rural-Postman-Problem):
 *
 * 1. Graph aus Revier-Abschnitten **und** den Straßen dazwischen bauen.
 * 2. Die Pflicht-Abschnitte über kürzeste Wege zu einem Netz verbinden.
 * 3. Knoten mit ungeradem Grad paarweise verbinden → der Graph wird eulersch.
 * 4. Euler-Tour nach Hierholzer, beginnend am Einstiegspunkt.
 */
export function planRoute(
  required: GraphSegment[],
  entry: LngLat,
  connectors: GraphSegment[] = [],
): PlannedRoute {
  const graph = buildGraph(required, connectors);
  const requiredEdges = new Set(
    graph.edges.map((_, i) => i).filter((i) => graph.edges[i].required),
  );
  if (requiredEdges.size === 0) return EMPTY;

  // Jede Gruppe ist ein Satz Pflicht-Abschnitte, der schon zusammenhängt.
  const remaining = components(graph, requiredEdges);

  const traversals: Traversal[] = [];
  const coordinates: LngLat[] = [];
  const seen = new Set<number>();

  let cursor = entry;
  let totalM = 0;
  let repeatM = 0;
  let connectorM = 0;
  let transferM = 0;
  let parts = 0;

  while (remaining.length > 0) {
    // Immer die nächstgelegene Gruppe, und darin der nächstgelegene Knoten.
    let pick = 0;
    let startNode = -1;
    let bestDist = Infinity;
    remaining.forEach((group, gi) => {
      for (const node of group.nodes) {
        const d = haversineM(cursor, graph.nodes[node]);
        if (d < bestDist) {
          bestDist = d;
          pick = gi;
          startNode = node;
        }
      }
    });

    const group = remaining.splice(pick, 1)[0];
    // Alles, was über das Straßennetz erreichbar ist, gehört in eine Tour.
    const merged = absorbReachable(graph, group, remaining);
    const items = connectGroups(graph, merged);
    augmentOddNodes(graph, items);
    const circuit = eulerCircuit(items, graph, startNode);
    parts++;

    for (const step of circuit) {
      const edge = graph.edges[step.item.edgeIdx];
      const forward = edge.a === step.from;
      const line = forward ? edge.geometry : [...edge.geometry].reverse();

      if (coordinates.length === 0) {
        coordinates.push(...line);
      } else {
        const gap = haversineM(coordinates[coordinates.length - 1], line[0]);
        if (gap > 1) {
          transferM += gap;
          coordinates.push(...line);
        } else {
          coordinates.push(...line.slice(1));
        }
      }

      totalM += edge.lengthM;
      if (!edge.required) connectorM += edge.lengthM;
      else if (step.item.duplicate || seen.has(edge.segmentId)) repeatM += edge.lengthM;

      traversals.push({
        segmentId: edge.segmentId,
        reversed: !forward,
        repeat: seen.has(edge.segmentId),
        required: edge.required,
        lengthM: edge.lengthM,
      });
      seen.add(edge.segmentId);
    }

    if (coordinates.length > 0) cursor = coordinates[coordinates.length - 1];
  }

  return {
    traversals,
    coordinates,
    totalM: Math.round(totalM + transferM),
    repeatM: Math.round(repeatM),
    connectorM: Math.round(connectorM),
    transferM: Math.round(transferM),
    parts,
    startAt: coordinates[0] ?? null,
  };
}

type Group = { nodes: number[]; edges: number[] };

/**
 * Alle Gruppen einsammeln, die über Verbindungsstraßen erreichbar sind. Sie
 * gehören in denselben Rundkurs, auch wenn sie keine gemeinsame Kreuzung
 * haben.
 */
function absorbReachable(graph: Graph, first: Group, pool: Group[]): Group[] {
  const { dist } = shortestPathsFrom(graph, first.nodes);
  const merged = [first];

  for (let i = pool.length - 1; i >= 0; i--) {
    if (pool[i].nodes.some((n) => Number.isFinite(dist[n]))) {
      merged.push(pool.splice(i, 1)[0]);
    }
  }

  return merged;
}

/**
 * Die Gruppen zu einem zusammenhängenden Netz verbinden: jeweils die
 * nächstliegende wird über den kürzesten Weg angebunden, die Kanten dieses
 * Wegs kommen als Verbindungsweg in die Tour.
 */
function connectGroups(graph: Graph, groups: Group[]): Item[] {
  const items: Item[] = groups[0].edges.map((edgeIdx) => ({ edgeIdx, duplicate: false }));
  const nodes = new Set<number>(groups[0].nodes);
  const used = new Set<number>(groups[0].edges);
  const pending = groups.slice(1);

  while (pending.length > 0) {
    const { dist, prevEdge } = shortestPathsFrom(graph, [...nodes]);

    let pick = -1;
    let target = -1;
    let best = Infinity;
    pending.forEach((group, gi) => {
      for (const node of group.nodes) {
        if (dist[node] < best) {
          best = dist[node];
          pick = gi;
          target = node;
        }
      }
    });

    if (pick === -1) break;

    // Den Weg dorthin als Verbindung aufnehmen.
    let node = target;
    let guard = 0;
    while (!nodes.has(node) && guard++ <= graph.edges.length) {
      const edgeIdx = prevEdge[node];
      if (edgeIdx < 0) break;
      if (!used.has(edgeIdx)) {
        used.add(edgeIdx);
        items.push({ edgeIdx, duplicate: false });
      }
      const edge = graph.edges[edgeIdx];
      node = edge.a === node ? edge.b : edge.a;
    }

    const group = pending.splice(pick, 1)[0];
    for (const edgeIdx of group.edges) {
      if (used.has(edgeIdx)) continue;
      used.add(edgeIdx);
      items.push({ edgeIdx, duplicate: false });
    }
    for (const n of group.nodes) nodes.add(n);
    // Die Knoten des Verbindungswegs gehören jetzt auch dazu.
    for (const item of items) {
      nodes.add(graph.edges[item.edgeIdx].a);
      nodes.add(graph.edges[item.edgeIdx].b);
    }
  }

  return items;
}

/**
 * Knoten mit ungeradem Grad paarweise über den kürzesten Weg verbinden
 * (Greedy-Matching). Erst danach existiert überhaupt eine Euler-Tour.
 */
function augmentOddNodes(graph: Graph, items: Item[]) {
  const degree = new Map<number, number>();
  const bump = (node: number) => degree.set(node, (degree.get(node) ?? 0) + 1);
  for (const item of items) {
    bump(graph.edges[item.edgeIdx].a);
    bump(graph.edges[item.edgeIdx].b);
  }

  const odd = [...degree.entries()].filter(([, d]) => d % 2 === 1).map(([n]) => n);
  if (odd.length < 2 || odd.length > MAX_ODD_NODES) return;

  const paths = new Map(odd.map((node) => [node, shortestPaths(graph, node)]));

  const pairs: { a: number; b: number; d: number }[] = [];
  for (let i = 0; i < odd.length; i++) {
    for (let j = i + 1; j < odd.length; j++) {
      const d = paths.get(odd[i])!.dist[odd[j]];
      if (Number.isFinite(d)) pairs.push({ a: odd[i], b: odd[j], d });
    }
  }
  pairs.sort((x, y) => x.d - y.d);

  const matched = new Set<number>();
  for (const pair of pairs) {
    if (matched.has(pair.a) || matched.has(pair.b)) continue;
    matched.add(pair.a);
    matched.add(pair.b);

    const { prevEdge } = paths.get(pair.a)!;
    let node = pair.b;
    let guard = 0;
    while (node !== pair.a && guard++ <= graph.edges.length) {
      const edgeIdx = prevEdge[node];
      if (edgeIdx < 0) break;
      items.push({ edgeIdx, duplicate: true });
      const edge = graph.edges[edgeIdx];
      node = edge.a === node ? edge.b : edge.a;
    }
  }
}

function eulerCircuit(items: Item[], graph: Graph, start: number): Step[] {
  const adjacency = new Map<number, number[]>();
  const push = (node: number, idx: number) => {
    const list = adjacency.get(node);
    if (list) list.push(idx);
    else adjacency.set(node, [idx]);
  };
  items.forEach((item, i) => {
    const edge = graph.edges[item.edgeIdx];
    push(edge.a, i);
    if (edge.b !== edge.a) push(edge.b, i);
  });

  const used = new Array<boolean>(items.length).fill(false);
  const pointer = new Map<number, number>();
  const from = adjacency.has(start) ? start : graph.edges[items[0].edgeIdx].a;

  const nodeStack: number[] = [from];
  const stepStack: Step[] = [];
  const circuit: Step[] = [];

  while (nodeStack.length > 0) {
    const node = nodeStack[nodeStack.length - 1];
    const links = adjacency.get(node) ?? [];
    let p = pointer.get(node) ?? 0;
    while (p < links.length && used[links[p]]) p++;
    pointer.set(node, p);

    if (p === links.length) {
      nodeStack.pop();
      const step = stepStack.pop();
      if (step) circuit.push(step);
      continue;
    }

    const idx = links[p];
    used[idx] = true;
    const item = items[idx];
    const edge = graph.edges[item.edgeIdx];
    const next = edge.a === node ? edge.b : edge.a;
    stepStack.push({ item, from: node });
    nodeStack.push(next);
  }

  // Hierholzer liefert die Tour rückwärts.
  return circuit.reverse();
}
