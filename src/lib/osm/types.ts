export type OsmTags = Record<string, string>;

export type OsmNode = {
  type: "node";
  id: number;
  lat: number;
  lon: number;
  tags?: OsmTags;
};

export type OsmWay = {
  type: "way";
  id: number;
  nodes: number[];
  geometry: { lat: number; lon: number }[];
  tags?: OsmTags;
};

export type OsmElement = OsmNode | OsmWay;

export function isWay(el: OsmElement): el is OsmWay {
  return el.type === "way";
}

export function isNode(el: OsmElement): el is OsmNode {
  return el.type === "node";
}

export type Bbox = { south: number; west: number; north: number; east: number };

export function bboxAround(lat: number, lng: number, radiusM: number): Bbox {
  const dLat = radiusM / 111_320;
  const dLng = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));
  return { south: lat - dLat, north: lat + dLat, west: lng - dLng, east: lng + dLng };
}

export function pad(box: Bbox, metres: number): Bbox {
  const dLat = metres / 111_320;
  const dLng = metres / (111_320 * Math.cos((((box.north + box.south) / 2) * Math.PI) / 180));
  return {
    south: box.south - dLat,
    north: box.north + dLat,
    west: box.west - dLng,
    east: box.east + dLng,
  };
}

export function inBbox(box: Bbox, lat: number, lon: number): boolean {
  return lat >= box.south && lat <= box.north && lon >= box.west && lon <= box.east;
}
