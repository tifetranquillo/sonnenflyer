# Demo snapshot

`sonnenflyer-demo.db` is the read-only snapshot used by the hosted demo
(Berlin-Steglitz/Zehlendorf, 7 km radius). It is generated from the Berlin
import and contains six **fabricated** example walks so that the dashboard and
reports have something to show.

```powershell
# 1. Build the full Berlin database (15 km around the centre)
npm run db:migrate
npm run import:osm

# 2. Cut the demo area and rebuild its districts and routes
npx tsx scripts/make-demo-area.ts berlin-steglitz

# 3. Add example walks (never run this against the real database)
$env:FLYER_DB="data/demo-source.db"; $env:NEXT_PUBLIC_AREA_ID="berlin-steglitz"
npx tsx scripts/seed-walks.ts 6

# 4. Pack a single, WAL-free snapshot for deployment
$env:FLYER_DB="data/demo-source.db"; npm run demo:pack
```

The snapshot is derived from OpenStreetMap data (© OpenStreetMap contributors,
ODbL). It is not part of the application's source licence; see the repository
README for attribution.

At runtime the demo copies this file to the temporary directory and works on
that copy. Walks created in the demo are ephemeral and reset when the function
instance is recycled.