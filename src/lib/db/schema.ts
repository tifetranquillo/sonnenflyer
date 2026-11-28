import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const config = sqliteTable("config", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const street = sqliteTable(
  "street",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    city: text("city"),
    postcode: text("postcode"),
    highway: text("highway").notNull(),
    lengthM: integer("length_m").notNull().default(0),
    houseCount: integer("house_count").notNull().default(0),
    score: integer("score").notNull().default(0),
    distanceFromCenterM: integer("distance_from_center_m").notNull().default(0),
    ring: integer("ring").notNull().default(0),
    districtId: integer("district_id"),
  },
  (t) => [
    uniqueIndex("street_name_city_idx").on(t.name, t.city),
    index("street_ring_idx").on(t.ring),
  ],
);

export const segment = sqliteTable(
  "segment",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    streetId: integer("street_id")
      .notNull()
      .references(() => street.id, { onDelete: "cascade" }),
    osmWayId: integer("osm_way_id").notNull(),
    idx: integer("idx").notNull(),

    /** GeoJSON LineString coordinates, [[lng, lat], ...] */
    geometry: text("geometry").notNull(),
    lengthM: integer("length_m").notNull(),
    centerLat: real("center_lat").notNull(),
    centerLng: real("center_lng").notNull(),
    minLat: real("min_lat").notNull(),
    minLng: real("min_lng").notNull(),
    maxLat: real("max_lat").notNull(),
    maxLng: real("max_lng").notNull(),

    houseCount: integer("house_count").notNull().default(0),
    /** JSON: { house: n, apartments: n, ... } */
    buildingMix: text("building_mix").notNull().default("{}"),
    avgBuildingAreaM2: integer("avg_building_area_m2").notNull().default(0),
    avgLevels: real("avg_levels").notNull().default(0),

    score: integer("score").notNull().default(0),
    /** JSON: { singleFamily: 0..1, buildingSize: 0..1, ... } */
    scoreBreakdown: text("score_breakdown").notNull().default("{}"),
    /** 0–100: wie gut die Datenlage den Score trägt. */
    confidence: integer("confidence").notNull().default(0),
    distanceFromCenterM: integer("distance_from_center_m").notNull().default(0),

    status: text("status", {
      enum: ["open", "partial", "done", "blocked"],
    })
      .notNull()
      .default("open"),
    lastVisitedAt: text("last_visited_at"),
    note: text("note"),

    districtId: integer("district_id").references(() => district.id, {
      onDelete: "set null",
    }),
    userId: text("user_id").notNull().default("me"),
  },
  (t) => [
    uniqueIndex("segment_way_idx").on(t.osmWayId, t.idx),
    index("segment_street_idx").on(t.streetId),
    index("segment_status_idx").on(t.status),
    index("segment_district_idx").on(t.districtId),
    index("segment_bbox_idx").on(t.minLat, t.minLng, t.maxLat, t.maxLng),
  ],
);

export const district = sqliteTable(
  "district",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Führende Straße plus Zahl der weiteren, ohne Ort. */
    name: text("name").notNull(),
    city: text("city"),
    centerLat: real("center_lat").notNull(),
    centerLng: real("center_lng").notNull(),
    /** GeoJSON Polygon coordinates (convex hull), [[[lng, lat], ...]] */
    polygon: text("polygon").notNull(),
    ring: integer("ring").notNull().default(0),
    distanceFromCenterM: integer("distance_from_center_m").notNull().default(0),
    segmentCount: integer("segment_count").notNull().default(0),
    houseCount: integer("house_count").notNull().default(0),
    /** Summe der Abschnitte — die Strecke, auf der verteilt wird. */
    lengthM: integer("length_m").notNull().default(0),
    /** Länge des berechneten Rundkurses, inklusive Verbindungs- und Doppelwegen. */
    routeM: integer("route_m").notNull().default(0),
    score: integer("score").notNull().default(0),
    /** 0–100: wie gut die Datenlage den Score trägt. */
    confidence: integer("confidence").notNull().default(0),
    estMinutes: integer("est_minutes").notNull().default(0),
    coveragePct: integer("coverage_pct").notNull().default(0),
  },
  (t) => [index("district_ring_idx").on(t.ring)],
);

export const walk = sqliteTable(
  "walk",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    startedAt: text("started_at")
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%SZ','now'))`),
    endedAt: text("ended_at"),
    durationS: integer("duration_s").notNull().default(0),
    pausedS: integer("paused_s").notNull().default(0),
    status: text("status", { enum: ["active", "finished", "discarded"] })
      .notNull()
      .default("active"),

    /** GeoJSON LineString coordinates of the recorded track */
    track: text("track").notNull().default("[]"),
    distanceM: integer("distance_m").notNull().default(0),
    /**
     * Zeitstempel des letzten übernommenen GPS-Punkts (epoch ms). Damit darf
     * die Offline-Queue ein Paket gefahrlos erneut senden.
     */
    lastPointAt: integer("last_point_at"),

    flyersDistributed: integer("flyers_distributed").notNull().default(0),
    /** Live counter during the walk, before the final correction */
    flyersCounted: integer("flyers_counted").notNull().default(0),

    weather: text("weather"),
    note: text("note"),
    districtId: integer("district_id").references(() => district.id, {
      onDelete: "set null",
    }),
    /** Planned route as ordered segment ids, JSON array */
    plannedRoute: text("planned_route").notNull().default("[]"),
    userId: text("user_id").notNull().default("me"),
  },
  (t) => [index("walk_started_idx").on(t.startedAt)],
);

export const walkSegment = sqliteTable(
  "walk_segment",
  {
    walkId: integer("walk_id")
      .notNull()
      .references(() => walk.id, { onDelete: "cascade" }),
    segmentId: integer("segment_id")
      .notNull()
      .references(() => segment.id, { onDelete: "cascade" }),
    source: text("source", { enum: ["gps", "manual", "route"] })
      .notNull()
      .default("gps"),
    coveredPct: integer("covered_pct").notNull().default(0),
    confirmed: integer("confirmed", { mode: "boolean" })
      .notNull()
      .default(false),
  },
  (t) => [primaryKey({ columns: [t.walkId, t.segmentId] })],
);

export type Street = typeof street.$inferSelect;
export type Segment = typeof segment.$inferSelect;
export type District = typeof district.$inferSelect;
export type Walk = typeof walk.$inferSelect;
export type WalkSegment = typeof walkSegment.$inferSelect;
export type SegmentStatus = Segment["status"];
