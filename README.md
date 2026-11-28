# SonnenFlyer

[![CI](https://github.com/tifetranquillo/sonnenflyer/actions/workflows/ci.yml/badge.svg)](https://github.com/tifetranquillo/sonnenflyer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A field tool for planning, walking and documenting solar flyer campaigns.
SonnenFlyer turns OpenStreetMap into a ranked map of streets, groups them into
walkable districts, records the route by GPS and produces a report for the
campaign.

Built as a single-user PWA: no accounts, no tracking, no external routing
service. The full pipeline runs locally; the hosted demo is a small,
precomputed Berlin snapshot.

> **Demo:** <https://sonnenflyer.vercel.app> (Berlin · Steglitz/Zehlendorf)

## Overview

Distributing flyers for a solar company is a routing problem disguised as a
walk. A street with 40 detached houses is worth more than a shopping street
with two addresses, and a district that is 20 minutes away needs to justify
the trip. SonnenFlyer makes that trade-off visible before the first doorbell:

- **Potential map** — every street segment is scored from OpenStreetMap data
  (building type, roof/footprint size, address density, storeys, residential
  land use).
- **Districts** — compact, walkable groups of streets sized to about 105
  minutes of work, with an optimised round trip.
- **Walk mode** — live GPS tracking, automatic segment detection, a large
  flyer counter and an offline queue.
- **Reports** — dashboard, per-walk report, A4 PDF with map, metrics and
  street list.
- **Honest uncertainty** — every score carries a data-confidence value, and
  the app explains what the number can and cannot tell you.

## Screenshots

| Map | Districts |
|---|---|
| ![Map](docs/map.png) | ![Districts](docs/reviere.png) |

| Walk | Reports |
|---|---|
| ![Walk](docs/lauf.png) | ![Reports](docs/berichte.png) |

<a href="docs/pdf.png"><img src="docs/pdf.png" width="420" alt="PDF report"></a>

## Features

- **Scored street map** — MapLibre, OpenStreetMap tiles or MapTiler, segment
  status (open / partial / done / blocked) and an optional score heatmap.
- **District suggestions** — compact districts ranked by potential, with
  travel distance as the tiebreaker; coverage by ring stays visible.
- **Round-trip routing** — a rural-postman heuristic (graph, odd-degree
  matching, Euler tour) runs locally, without an external routing API.
- **GPS auto-detection** — a segment counts as done when accurate points
  cover at least 60 % of its length; manual corrections always win.
- **Flyer counter** — `+1 / +10` with haptics, pause and resume.
- **Finish sheet** — flyers distributed, weather, note and a checklist of the
  detected segments. The finish button never waits for the network.
- **Dashboard & PDF** — flyers/hour is the lead metric; the PDF is the same
  HTML report printed by a headless browser, including the map image.
- **Offline-first** — service worker, cached map tiles, GPS queue in
  `localStorage`.
- **Dark mode, reduced motion, safe areas** — built for one-handed use on a
  phone in the field.

## Tech Stack

| Layer | Technology |
|---|---|
| App | Next.js 15 (App Router), React 19, TypeScript |
| Map | MapLibre GL JS, MapTiler / OpenStreetMap |
| Motion | `motion/react` (springs, sheets, gestures) |
| Styling | Tailwind CSS v4 |
| Data | SQLite, Drizzle ORM |
| OSM import | `osm-pbf-parser-node`, Geofabrik extracts |
| PDF | Puppeteer (self-host) / browser print (demo) |
| Offline | Service worker, `localStorage` queue |

## Architecture

```
                        ┌──────────────────────────────┐
  Browser (PWA) ──────► │ Next.js App Router           │
  MapLibre + Motion     │  pages · API routes          │
                        └───────┬──────────────┬───────┘
                                │              │
                     ┌──────────▼───┐   ┌──────▼────────┐
                     │ SQLite       │   │ OSM import    │
                     │ Drizzle      │   │ PBF → segments│
                     │ streets,     │   │ → score →     │
                     │ segments,    │   │ districts →   │
                     │ districts,   │   │ routes        │
                     │ walks        │   └──────┬────────┘
                     └──────────────┘          │
                                        ┌──────▼────────┐
                                        │ Geofabrik PBF │
                                        └───────────────┘
```

The **full app** is self-hosted: SQLite, local OSM import, Puppeteer for PDF.
The **demo** is a separate, small deployment: a precomputed
Berlin-Steglitz/Zehlendorf snapshot (including six fabricated example walks)
that is copied into a writable temp file at runtime, with browser print instead
of Puppeteer. Both share the same code base.

## Getting Started

Requires Node.js 22+.

```bash
npm install
cp .env.example .env.local     # optional: MapTiler key
npm run db:migrate
npm run import:osm             # builds segments, scores, districts, routes
npm run preview                # production build on :3100
```

`npm run import:osm` downloads the configured Geofabrik extract (Berlin,
~96 MB) into `data/osm/`, reads it once and writes the scored data to
`data/sonnenflyer.db`. The extract stays cached; re-running the import after
a scoring change takes a few minutes.

For development use `npm run dev`; the service worker is intentionally not
registered there.

### Environment

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_MAPTILER_KEY` | Optional. Without it the app falls back to OSM raster tiles. |
| `AREA_ID` / `NEXT_PUBLIC_AREA_ID` | Area from `src/lib/areas.ts` (default `berlin`). |
| `FLYER_DB` | Optional alternative database path. |
| `FLYER_DIST_DIR` | Optional build directory for a second instance. |
| `FLYER_SELF_URL` | Origin the PDF printer uses to reach the app itself. |

### Adding your own area

1. Add an entry to `AREAS` in `src/lib/areas.ts` (centre, radius, PBF URL and
   file).
2. Set `AREA_ID` and `NEXT_PUBLIC_AREA_ID` to its id.
3. Run `npm run import:osm`.

A Geofabrik extract is ideal. City-states such as Berlin and Hamburg have
their own files; for other cities use the state extract or a BBBike extract.

### Demo deployment

The hosted demo is the same app with `DEMO_MODE=1`. The committed
`demo/sonnenflyer-demo.db` is a single-file SQLite snapshot (Berlin plus six
fabricated example walks). On the first request it is copied into the
platform's temporary directory, so the demo can be read and written within one
instance while the shipped snapshot stays untouched.

Environment for the demo:

```
DEMO_MODE=1
NEXT_PUBLIC_DEMO_MODE=1          # must be set at build time
FLYER_DB=demo/sonnenflyer-demo.db
AREA_ID=berlin-steglitz
NEXT_PUBLIC_AREA_ID=berlin-steglitz
NEXT_PUBLIC_MAPTILER_KEY=...     # optional, domain-restricted
```

No external database is needed. Reads are edge-cached; walks created in the
demo are ephemeral and reset when the instance is recycled. The PDF button
opens the browser print view instead of launching Chromium.

## The Potential Score

The score answers one question:

> “How likely are there suitable single-family roofs on this street, and how
> efficiently can I reach them on foot?”

It is **not** a solar yield forecast. It does not know roof orientation, tilt,
shading, ownership or actual consumption.

| Signal | Weight | Logic |
|---|---|---|
| Single-family share | 34 % | `house`/`detached`/`semidetached_house`/`bungalow` high; `apartments`/`dormitory` low |
| Roof / footprint size | 22 % | larger building footprint = larger roof; plateau at ~200 m² |
| Address density per 100 m | 22 % | many house numbers on a short street = efficient |
| Storeys | 11 % | 1–2 storeys preferred; taller buildings are usually apartments |
| Residential purity | 11 % | `landuse=residential`; penalty for industrial/retail/commercial |

Distance from the centre is **not** part of the score. It only drives the
rings and the “travel distance” sort order.

### `building=yes`

In Berlin, 238,044 of 536,437 buildings are tagged only as `building=yes`
(44 %). A flat 0.4 value would flatten almost half the city. The import
therefore infers the building class from storeys and footprint:

- ≥ 4 storeys → apartment building (low value)
- ≤ 2 storeys and ≥ 80 m² footprint → likely house (high value)
- no storeys but a large footprint → damped house value
- otherwise → neutral default

Allotment houses, garages, sheds, commercial buildings, schools and churches
are not counted as residential buildings.

### Confidence

Every segment and district carries a 0–100 **data confidence**:

```
confidence =
  0.4 × address coverage
+ 0.3 × share of buildings with a specific type
+ 0.2 × share of buildings with building:levels
+ 0.1 × share of buildings with roof:shape
× sample-size factor
```

The UI shows “data good / medium / thin”. It is a deliberate signal that the
score is only as good as the underlying OpenStreetMap data.

### What Berlin actually provides

Data check of the Berlin extract (2026):

| Feature | Value |
|---|---|
| Buildings | 536,437 |
| Address nodes | 334,185 (99.7 % with street) |
| `building=yes` | 238,044 (44 %) |
| `building:levels` present | 177,753 (33 %) |
| `roof:shape` present | 108,016 (20 %) |
| `roof:orientation` / `roof:angle` | 0.5 % / 0.1 % |
| `landuse=residential` | 12,264 polygons |

**Conclusion:** Berlin is good enough to **rank streets**, but not to compute
roof orientation, shading or kWh. A real solar-potential product would need
the Berlin LoD2 building model and a terrain model — a separate data project,
not part of this demo.

### Datasets

The repository ships no database; both datasets are generated by the import.

| | Full self-host default | Hosted demo |
|---|---|---|
| Area | Berlin, 15 km around the centre | Berlin-Steglitz/Zehlendorf, 7 km |
| Segments | 80,738 | 20,955 |
| Segments with addresses | 53,180 | 13,522 |
| Addresses | 324,435 | 80,059 |
| Districts | 2,317 | 562 |
| Average score | 39 / 100 | 38 / 100 |
| Average data confidence | 56 / 100 | 67 / 100 |
| Snapshot size | — | ~11 MB |

The demo area is the south-west of Berlin: Zehlendorf, Dahlem, Grunewald and
Lichterfelde — the strongest single-family and villa areas. The full default
covers the whole city and is deliberately mixed: high scores in the outer
single-family areas, lower scores in the apartment-dominated centre.

## Project Structure

```
src/app/              Next.js App Router (tabs, API routes, print view)
src/components/       UI primitives, map, districts, walk, reports
src/lib/
  areas.ts            areas: centre, radius, PBF source
  db/                 Drizzle schema, client, coverage
  geo/                distance, projection, hull, spatial grid
  scoring/            potential score and weights
  districts/          clustering, rebuild, route planning
  routing/            street graph, Euler tour, round trip
  walk/               GPS detection, track, tracker hook
  reports/            metrics, walk report, PDF
  osm/                PBF download, extraction, segmentation
scripts/              import, migrate, screenshots, self-checks
drizzle/              generated SQL migrations
public/               service worker and manifest icons
data/                 SQLite database and cached PBF (not in git)
```

## Data Pipeline

```
Geofabrik PBF
  → filter nodes to the area bounding box
  → split named walkable ways at intersections
  → assign buildings and addresses to the nearest segment
  → compute the potential score and confidence
  → cluster segments into districts
  → plan a round trip for every district
  → write to SQLite
```

The import is repeatable and preserves walk history: segments are matched by
`osm_way_id` + `idx`, so `segment.status`, `walk` and `walk_segment` survive
an update.

## Privacy

- No accounts, no analytics, no third-party trackers.
- Walk data stays in your database (self-host) or in the ephemeral demo
  database.
- GPS is only read while a walk is active.
- The only external requests are map tiles and the OSM extract download.

## Security

- No accounts, cookies, analytics or server actions.
- `next/image` is not used, so the Image Optimization API is not exposed.
- MapLibre never receives user-supplied HTML; popups are not used for OSM data.
- `npm audit` currently still flags advisories that require major upgrades
  (MapLibre 6, Next 16). They affect features this app does not use and are
  tracked separately from the showcase release.

## Data & Licensing

- **Code:** MIT — see [LICENSE](LICENSE).
- **Streets, buildings, addresses, land use:** OpenStreetMap, ODbL.
  Attribution: <https://www.openstreetmap.org/copyright>.
- **Map tiles:** MapTiler or OpenStreetMap; attribution is shown on the map.
- **Demo data:** derived from OpenStreetMap. The committed
  `demo/sonnenflyer-demo.db` contains six fabricated example walks and is
  provided for the hosted demo only.

## Status

- [x] Phase 1 — setup, design system, schema, OSM import, map, segment sheet
- [x] Phase 2 — districts, rings, route optimisation
- [x] Phase 3 — walk mode, GPS detection, flyer counter
- [x] Phase 4 — reports, dashboard, PDF
- [x] Phase 5 — PWA polish, offline queue, haptics
- [x] Phase 6 — SonnenFlyer rebrand, Berlin demo, score confidence
- [ ] Phase 7 — hosted demo deployment

## License

[MIT](LICENSE) for the source code. Map data is © OpenStreetMap contributors,
available under the Open Database License.