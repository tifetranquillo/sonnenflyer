import { and, eq, gte, lte } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { READ_CACHE } from "@/lib/cache";
import { segment, street } from "@/lib/db/schema";

/**
 * GET /api/segments?bbox=west,south,east,north
 * Liefert die Abschnitte im Ausschnitt als GeoJSON für MapLibre.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const bbox = url.searchParams.get("bbox");
  const districtId = url.searchParams.get("district");

  const filters = [];

  if (bbox) {
    const [west, south, east, north] = bbox.split(",").map(Number);
    if ([west, south, east, north].some((n) => !Number.isFinite(n))) {
      return NextResponse.json({ error: "bbox ungültig" }, { status: 400 });
    }
    // Bounding-Box-Überlappung: die vorberechneten Grenzen machen das zu
    // einem reinen Index-Scan.
    filters.push(
      and(
        lte(segment.minLng, east),
        gte(segment.maxLng, west),
        lte(segment.minLat, north),
        gte(segment.maxLat, south),
      ),
    );
  }

  if (districtId) {
    filters.push(eq(segment.districtId, Number(districtId)));
  }

  const rows = db
    .select({
      id: segment.id,
      geometry: segment.geometry,
      status: segment.status,
      score: segment.score,
      confidence: segment.confidence,
      houseCount: segment.houseCount,
      lengthM: segment.lengthM,
      districtId: segment.districtId,
      name: street.name,
    })
    .from(segment)
    .innerJoin(street, eq(segment.streetId, street.id))
    .where(filters.length > 0 ? and(...filters) : undefined)
    .limit(12000)
    .all();

  return NextResponse.json(
    {
      type: "FeatureCollection",
      features: rows.map((row) => ({
        type: "Feature",
        id: row.id,
        geometry: { type: "LineString", coordinates: JSON.parse(row.geometry) },
        properties: {
          id: row.id,
          name: row.name,
          status: row.status,
          score: row.score,
          confidence: row.confidence,
          houseCount: row.houseCount,
          lengthM: row.lengthM,
          districtId: row.districtId,
        },
      })),
    },
    { headers: { "Cache-Control": READ_CACHE } },
  );
}
