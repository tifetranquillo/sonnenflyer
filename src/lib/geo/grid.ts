import type { LngLat } from ".";

/**
 * Einfacher Raster-Index für Punkt-in-Nähe-Abfragen. Ersetzt einen R-Tree,
 * reicht für die Größenordnung dieses Projekts und hat keine Abhängigkeiten.
 */
export class SpatialGrid<T> {
  private cells = new Map<string, T[]>();

  constructor(private cellSizeDeg = 0.002) {}

  private key(lng: number, lat: number) {
    return `${Math.floor(lng / this.cellSizeDeg)}:${Math.floor(lat / this.cellSizeDeg)}`;
  }

  insert(item: T, box: { minLng: number; minLat: number; maxLng: number; maxLat: number }) {
    const x0 = Math.floor(box.minLng / this.cellSizeDeg);
    const x1 = Math.floor(box.maxLng / this.cellSizeDeg);
    const y0 = Math.floor(box.minLat / this.cellSizeDeg);
    const y1 = Math.floor(box.maxLat / this.cellSizeDeg);

    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const k = `${x}:${y}`;
        const bucket = this.cells.get(k);
        if (bucket) bucket.push(item);
        else this.cells.set(k, [item]);
      }
    }
  }

  /** Alle Kandidaten in den Zellen um einen Punkt, inklusive Nachbarzellen. */
  near(point: LngLat, rings = 1): T[] {
    const x0 = Math.floor(point[0] / this.cellSizeDeg);
    const y0 = Math.floor(point[1] / this.cellSizeDeg);
    const found = new Set<T>();

    for (let dx = -rings; dx <= rings; dx++) {
      for (let dy = -rings; dy <= rings; dy++) {
        const bucket = this.cells.get(`${x0 + dx}:${y0 + dy}`);
        if (bucket) for (const item of bucket) found.add(item);
      }
    }
    return [...found];
  }
}
