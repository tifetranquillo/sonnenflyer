# AGENTS.md — Arbeitsanweisungen für KI-Agenten

Dieses Projekt ist bewusst so gebaut, dass es per KI erweiterbar ist.
Lies vor jeder Änderung `CONCEPT.md` — dort stehen die verbindlichen
Produkt- und Design-Entscheidungen.

## Grundregeln

1. **`CONCEPT.md` ist die Wahrheit.** Weicht eine Anforderung davon ab,
   erst `CONCEPT.md` aktualisieren, dann implementieren.
2. **Design folgt dem `apple-design`-Skill.** Abschnitt 8 in `CONCEPT.md`
   ist nicht verhandelbar: Federn statt CSS-Transitions für Gesten,
   Feedback auf Pointer-Down, Interruptibility, translucent Chrome.
3. **Keine neuen Abhängigkeiten ohne Not.** Der Stack ist klein gehalten,
   damit er verständlich bleibt.
4. **Deutsch in der UI**, Englisch im Code (Variablen, Dateien, Kommentare).
5. **Kommentare sparsam** — nur wo das Verhalten nicht aus dem Code folgt.

## Struktur

```
src/app/              Next.js App Router — Seiten und API-Routes
  (tabs)/             die vier Haupt-Screens mit gemeinsamer Tab-Bar
  api/                REST-Endpunkte
src/components/       React-Komponenten
  ui/                 Design-System-Primitives (Sheet, Button, Segmented, Screen)
  map/                MapLibre-Wrapper, Layer und das Segment-Sheet
  districts/          Revier-Liste, Mini-Karte, Revier-Sheet
  walk/               Lauf-Screen, HUD, Flyer-Zähler, Abschluss-Formular
  reports/            Dashboard, Lauf-Liste, Bericht und Druckvorlage
src/lib/
  areas.ts            Gebiete: Mittelpunkt, Radius, PBF-Quelle
  db/                 Drizzle-Schema, Client, Abdeckungs-Berechnung
  geo/                Geometrie-Mathematik (Distanz, Projektion, Hull, Raster)
  scoring/            Potenzial-Score — Gewichte hier zentral
  districts/          Revier-Zuschnitt, Neuaufbau, Routenplanung
  routing/            Straßengraph, Euler-Tour, Rundkurs-Berechnung
  walk/               GPS-Erkennung, Track-Aufnahme, Tracker-Hook
  reports/            Kennzahlen, Lauf-Bericht, PDF-Druck
  osm/                PBF-Auszug laden und einlesen, Segmentierung, Parsing
  map/                MapLibre-Stile
  motion.ts           Feder-Presets, Projektion, Rubber-Banding, Haptik
scripts/              CLI-Skripte (Migration, OSM-Import, Selbstkontrolle)
public/               Service Worker und die Icons des Manifests
data/                 SQLite-Datei (nicht im Git)
drizzle/              generierte SQL-Migrationen (im Git)
```

## Gebiete

Ein Gebiet wird in `src/lib/areas.ts` definiert: Mittelpunkt, Radius und
PBF-Quelle. Der Standard ist **Berlin**. `AREA_ID` wählt das Gebiet
serverseitig, `NEXT_PUBLIC_AREA_ID` muss denselben Wert haben, damit der
Browser denselben Mittelpunkt sieht.

Eine eigene Stadt ergänzen:

1. Eintrag in `AREAS` anlegen (Geofabrik-/BBBike-URL, Dateiname, Radius).
2. `AREA_ID` und `NEXT_PUBLIC_AREA_ID` in `.env.local` setzen.
3. `npm run import:osm` — baut Abschnitte, Scores, Reviere und Routen.
4. Für CLI-Skripte `AREA_ID` zusätzlich in der Shell setzen.

Der Import ist wiederholbar: `segment.status`, `walk` und `walk_segment`
bleiben unangetastet (Matching über `osm_way_id` + `idx`).

Für die gehostete Demo wird aus dem vollen Gebiet ein kleinerer Snapshot
geschnitten und mit Beispiel-Läufen bestückt:

```powershell
npx tsx scripts/make-demo-area.ts berlin-steglitz
$env:FLYER_DB="data/demo-source.db"; $env:NEXT_PUBLIC_AREA_ID="berlin-steglitz"
npx tsx scripts/seed-walks.ts 6
$env:FLYER_DB="data/demo-source.db"; npm run demo:pack
```

## Schema-Änderungen

```bash
npm run db:generate   # Migration aus src/lib/db/schema.ts erzeugen
npm run db:migrate    # auf data/sonnenflyer.db anwenden
```

Niemals `drizzle-kit push` benutzen — das würde Tabellen neu anlegen und
die Lauf-Historie verlieren. Beim Rebrand wurden die Migrationen einmalig
zu einer sauberen Initial-Migration zusammengefasst; alte Datenbanken
werden nicht automatisch migriert.

## Score

Alle Gewichte und Schwellen stehen in `src/lib/scoring/weights.ts`.
Der Score ist eine **relative Heuristik für Solar-Leads**, keine
Ertragsprognose:

- `building=yes` wird aus Etagen und Grundfläche eingeordnet.
- Gartenhäuser, Garagen, Gewerbe usw. zählen nicht als Wohngebäude.
- Die Nähe zum Mittelpunkt ist **kein** Score-Faktor mehr; sie dient nur
  der Ring-Sortierung.
- `confidence` (0–100) sagt, wie gut die Datenlage den Score trägt.

Nach Änderungen am Score `npm run import:osm` erneut laufen lassen — der
OSM-Auszug liegt im Cache, das dauert nur wenige Minuten. Nach Änderungen
am Revier-Zuschnitt reicht `npm run recluster`.

## Konventionen

- **Geometrie** immer als GeoJSON (`[lng, lat]`-Reihenfolge, WGS84).
- **Längen** in Metern, **Dauern** in Sekunden, beides als Integer.
- **Zeitstempel** als ISO-8601-UTC-String.
- **Status-Enums** nur die in `CONCEPT.md` definierten Werte.
- **Scoring-Gewichte** ausschließlich in `src/lib/scoring/weights.ts`.
- **Keine Geschäftslogik in Komponenten** — rein in `src/lib/`.

## Nach jeder Änderung

```bash
npm run typecheck
npm run lint
```

## Aufs Handy bringen

```bash
npm run preview       # bauen und im Produktionsmodus auf 3100 starten
```

Nicht `npm run dev` für die eigentliche Nutzung: im Dev-Modus braucht der
erste Aufruf eines Screens 15 bis 20 Sekunden statt 20 Millisekunden, und
der **Service Worker wird absichtlich nicht angemeldet** — ein Cache über
`_next/static` legt das Hot-Reloading lahm. Ohne ihn gibt es kein Offline.

Nach einer Änderung an `public/sw.js` die `VERSION` darin hochzählen, sonst
behalten installierte Geräte die alte Strategie.

## Berichte und PDF

```bash
npx tsx scripts/pdf-check.ts bericht.pdf 1   # eine PDF-Seite als PNG ansehen
npm run icons                                # Manifest-Icons neu erzeugen
```

Der PDF-Bericht ist die Seite `/druck/[id]`, gedruckt von Puppeteer. Wer das
Layout ändert, prüft es in **beiden** Formen: `scripts/shot.ts /druck/7
desktop` zeigt die Vorlage, `scripts/pdf-check.ts` das Ergebnis. Nur das
zweite verrät Seitenumbrüche.

## Offline prüfen

```bash
npx tsx scripts/offline-test.ts 3102
```

Setzt eine Instanz im **Produktionsmodus** voraus. Das Skript füllt die
Caches, schaltet das Netz ab und prüft, ob die Screens noch tragen.

## Testdaten erfinden

```bash
$env:FLYER_DB="data/test.db"; npx tsx scripts/seed-walks.ts 7
```

Erzeugt abgeschlossene Läufe, damit sich Dashboard und Berichte ansehen
lassen. Gegen `data/sonnenflyer.db` bricht das Skript ab — erfundene Läufe
in der echten Historie wären eine Fälschung.

## Oberfläche selbst prüfen

Nicht über das Aussehen spekulieren — ansehen. `scripts/shot.ts` öffnet die
laufende App in einem Headless-Browser, macht einen Screenshot und meldet
Konsolenfehler, fehlgeschlagene Anfragen und den Zustand der Karte.

```bash
npx tsx scripts/shot.ts /                      # mobil, hell
npx tsx scripts/shot.ts / dark                 # Dark Mode
npx tsx scripts/shot.ts / klick=Hybrid         # Schalter betätigen
npx tsx scripts/shot.ts / tipp=auto            # Abschnitt antippen
npx tsx scripts/shot.ts /reviere desktop       # anderer Screen, Desktop
npx tsx scripts/shot.ts /lauf gps=13.405,52.52 # Standort vortäuschen
npx tsx scripts/shot.ts / port=3101            # gegen eine Test-Instanz
```

Die Karte liegt im Dev-Modus als `window.__sfMap` offen, damit das Skript
Layer, Zoom und gezeichnete Objekte abfragen kann.

Fallen, die so gefunden wurden und leicht wiederkehren:

- MapLibre setzt `.maplibregl-map { position: relative }` auf den Container
  und überschreibt ein `absolute` aus Tailwind. Deshalb braucht der
  Kartencontainer zusätzlich `h-full w-full`, sonst fällt er auf Höhe 0.
- MapLibre v5 legt die Daten einer GeoJSON-Source nicht mehr über `_data`
  offen. Änderungen laufen über `MapControls` in `MapView`.
- Der Headless-Browser zeichnet in Software. Läuft gerade eine
  Kamera-Animation, erwischt der Screenshot sonst ein **halb gezeichnetes
  Bild** — Kacheln da, Linien noch nicht. `shot.ts` wartet deshalb auf
  `idle`. Fehlen Linien im Bild, erst `renderedSegments` in der Ausgabe
  prüfen, bevor man im Code sucht.

## Gegen eine Kopie testen

Endpunkte, die schreiben, nie gegen `data/sonnenflyer.db` prüfen:

```bash
Copy-Item data\sonnenflyer.db data\test.db; Copy-Item data\sonnenflyer.db-wal data\test.db-wal
$env:FLYER_DB="data/test.db"; $env:FLYER_DIST_DIR=".next-test"
npm exec -- next dev -p 3101
npx tsx scripts/walk-test.ts 3101
```

`scripts/walk-test.ts` spielt einen kompletten Lauf durch: Revier holen, Lauf
starten, GPS-Punkte entlang der Route senden, Erkennung prüfen, abschließen
und gegenprüfen, was in der Datenbank steht. `FLYER_DIST_DIR` ist Pflicht —
zwei Dev-Server im selben `.next` streiten sich um den Webpack-Cache und
liefern sporadisch 404.

## Was Vorsicht braucht

- `data/sonnenflyer.db` enthält echte Lauf-Historie. Nie löschen oder neu
  anlegen, ohne vorher zu fragen. Der OSM-Import muss Straßen-Daten
  aktualisieren, aber `segment.status`, `walk` und `walk_segment`
  unangetastet lassen (Matching über `osm_way_id` + `idx`).
- `.env.local` enthält den MapTiler-Key und wird nicht committet.
- `scripts/seed-walks.ts` darf nie gegen `data/sonnenflyer.db` laufen.
- Puppeteer ist eine **Laufzeit**-Abhängigkeit, nicht bloß ein Werkzeug: der
  PDF-Export braucht es. Es steht deshalb in `serverExternalPackages`.
- `data/osm/*.osm.pbf` ist der große Geofabrik-Auszug. Nicht löschen,
  sonst lädt der nächste Import ihn erneut herunter.
- Overpass ist für dieses Datenvolumen untauglich (siehe `CONCEPT.md`).
  Nicht wieder darauf umstellen.