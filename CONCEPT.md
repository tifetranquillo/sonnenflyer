# SonnenFlyer — Konzept

Eine iOS-artige Web-App (PWA) zum Planen, Tracken und Dokumentieren von
Flyer-Verteilläufen für Solarunternehmen.

**Vollversion (Standard):** Berlin, 15 km Radius um den Stadtmittelpunkt
(`52.52 N, 13.405 E`). Weitere Gebiete werden in `src/lib/areas.ts`
definiert und mit `npm run import:osm` aufgebaut.

**Demo-Gebiet:** Berlin-Steglitz/Zehlendorf, 7 km Radius um `52.456 N,
13.32 E` — die stärksten Einfamilienhaus- und Villenlagen. Der Snapshot ist
klein genug für das Vercel-Bundle.

---

## 1. Entscheidungen

| Thema | Entscheidung |
|---|---|
| Karten-Tiles | MapTiler Free-Key (`NEXT_PUBLIC_MAPTILER_KEY`), Stile: Standard / Satellit / Hybrid. Ohne Key freie OSM-Rasterkacheln. |
| Straßen-Daten | OpenStreetMap, Geofabrik-Auszug je Gebiet (Berlin ~96 MB), lokal verarbeitet. |
| Tracking-Granularität | Straßen-**Abschnitte** (OSM-Ways zwischen Kreuzungen), in der UI nach Straßennamen gruppiert. |
| Abhaken | GPS-Automatik während des Laufs **+** manuelle Korrektur per Tap. |
| Routen | Optimierter Rundkurs pro Revier, serverseitig berechnet, ohne externen Routing-Dienst. |
| Berichte | PDF-Export (A4) mit Kartenbild, Kennzahlen und Straßenliste. |
| Nutzer | Single-User, kein Login. DB führt trotzdem `user_id` für späteres Team. |
| Betrieb | Vollversion self-hosted (SQLite, Puppeteer). Demo als kleine, getrennte Instanz mit Berlin-Daten. |
| Hosting | Demo: Vercel Hobby mit vorberechnetem SQLite-Snapshot. Vollversion: eigener Server oder Container. |

---

### Warum kein Overpass

Die erste Fassung holte die Daten über die Overpass-API. Schon ein
Mittelstadt-Gebiet umfasst zehntausende Straßenabschnitte und über 100.000
Gebäude — die freien Overpass-Instanzen beantworten das nicht zuverlässig
(dauerhaft 429/500/504, auch bei kleinen Kacheln und mit Wartezeiten).

Stattdessen wird einmalig der Geofabrik-Auszug des Gebiets geladen und in
einem Durchlauf lokal verarbeitet:

- Knoten werden direkt beim Lesen auf die Gebiets-Bounding-Box gefiltert,
  dadurch bleibt der Speicherbedarf überschaubar.
- Weil *alle* Straßen-Ways zur Kreuzungserkennung herangezogen werden —
  auch unbenannte Wege und Feldwege — werden die Abschnitte sauberer
  geteilt als es über Overpass möglich war.
- Der Auszug wird in `data/osm/` zwischengespeichert und nach 14 Tagen
  erneuert. Ein erneuter Import läuft damit in wenigen Minuten, was das
  Nachjustieren der Scoring-Gewichte praktikabel macht.

---

## 2. Datenmodell (SQLite / Drizzle)

```
config            key, value                      — Einstellungen
street            id, osm_way_id, name, city, postcode, geometry(GeoJSON LineString),
                  length_m, start/end, bbox, district_id,
                  house_count, building_mix(json), avg_building_area,
                  score, score_breakdown(json), distance_from_center_m
segment           id, street_id, idx, geometry, length_m, house_count,
                  status(open|partial|done|blocked), last_visited_at, note,
                  score, confidence, distance_from_center_m
district          id, name, city, centroid, polygon(hull), ring(0..n),
                  segment_count, house_count, length_m, route_m,
                  score, confidence, est_minutes, coverage_pct
walk              id, started_at, ended_at, duration_s, paused_s,
                  status(active|finished|discarded),
                  track(GeoJSON LineString), distance_m, last_point_at,
                  flyers_counted, flyers_distributed, weather, note,
                  district_id, planned_route
walk_segment      walk_id, segment_id, source(gps|manual|route), covered_pct,
                  confirmed
```

`district.length_m` ist die Verteilstrecke, `district.route_m` die tatsächlich
zu laufende Strecke des Rundkurses. Beide Zahlen werden gebraucht: die erste
sagt, wie viel Arbeit drinsteckt, die zweite, wie lange man unterwegs ist.

`house_count` zählt **Adressen** (`addr:housenumber`), nicht Wohnungen. In
der UI heißt der Wert deshalb „Adressen“. Ein Mehrfamilienhaus mit 20
Wohnungen zählt als eine Adresse — für Solar-Leads ist das vertretbar, für
eine Haushaltsprognose wäre es zu wenig.

`walk.last_point_at` ist der Zeitstempel des letzten übernommenen GPS-Punkts.
Damit darf die Offline-Queue ein Paket gefahrlos erneut senden.

Geometrie wird als GeoJSON-Text gespeichert; räumliche Abfragen laufen über
die vorberechneten Bounding-Boxen plus In-Memory-Filter. Das reicht für
~20.000–50.000 Segmente locker und hält die Abhängigkeiten minimal.

---

## 3. Der Potenzial-Score

Der Score beantwortet eine begrenzte Frage:

> „Wie wahrscheinlich liegen auf dieser Straße geeignete
> Einfamilienhaus-Dächer, und wie effizient erreiche ich sie zu Fuß?“

Er ist **keine Ertragsprognose** und sagt nichts über Dachausrichtung,
Verschattung, Eigentümer oder tatsächlichen Stromertrag.

### Signale und Gewichte

| Signal | Gewicht | Logik |
|---|---|---|
| Einfamilienhaus-Anteil | 34 % | `building=house\|detached\|semidetached_house\|bungalow` hoch; `apartments\|dormitory` niedrig |
| Dach-/Grundfläche | 22 % | größere Gebäudegrundfläche = größeres Dach; Plateau ab ~200 m² |
| Adressdichte pro 100 m | 22 % | viele Hausnummern auf kurzer Strecke = effizient |
| Geschossigkeit | 11 % | 1–2 Etagen bevorzugt; hohe Gebäude sind meist Mehrfamilienhäuser |
| Reine Wohnlage | 11 % | `landuse=residential`, Abzug bei `industrial\|retail\|commercial` |

Abzüge: Durchgangsstraßen (`highway=primary\|secondary`), Sackgassen ohne
Hausnummern, Segmente ohne jedes Gebäude, `status=blocked`.

**Nicht mehr im Score:** die Entfernung zum Mittelpunkt. Sie sortiert nur
noch die Ringe und die Vorschlagsliste („Anfahrt“), ist aber kein
Solar-Signal.

### `building=yes` auflösen

In Berlin tragen 238.044 von 536.437 Gebäuden nur `building=yes` (44 %).
Eine pauschale 0,4-Bewertung würde fast die Hälfte der Stadt nivellieren.
Deshalb wird die Bauart aus Etagen und Grundfläche abgeleitet:

- ≥ 4 Etagen → Mehrfamilienhaus (niedriger Wert)
- ≤ 2 Etagen und ≥ 80 m² Grundfläche → wahrscheinlich Haus (hoher Wert)
- ohne Etagen, aber große Grundfläche → gedämpfter Haus-Wert
- sonst → neutraler Default

Gartenhäuser (`allotment_house`), Garagen, Schuppen, Gewerbe, Schulen,
Kirchen usw. zählen nicht als Wohngebäude.

### Confidence

Jeder Abschnitt und jedes Revier trägt eine **Datenlage** von 0 bis 100:

```
confidence =
  0,4 × Adressabdeckung
+ 0,3 × Anteil Gebäude mit spezifischem Typ
+ 0,2 × Anteil Gebäude mit building:levels
+ 0,1 × Anteil Gebäude mit roof:shape
× Stichprobenfaktor (kleine Abschnitte abwerten)
```

Die UI zeigt „Datenlage gut / mittel / dünn“. Das ist ehrlicher als eine
Scheingenauigkeit und macht sichtbar, wo OSM dünn ist.

### Was Berlin wirklich hergibt

Ein Datencheck des Berliner Auszugs (Stand 2026):

| Merkmal | Wert |
|---|---|
| Gebäude | 536.437 |
| Adress-Knoten | 334.185 (99,7 % mit Straße) |
| `building=yes` | 238.044 (44 %) |
| `building:levels` vorhanden | 177.753 (33 %) |
| `roof:shape` vorhanden | 108.016 (20 %) |
| `roof:orientation` / `roof:angle` | 0,5 % / 0,1 % |
| `landuse=residential` | 12.264 Flächen |

**Fazit:** Berlin ist deutlich besser als ein ländlicher Auszug. Für ein
**Ranking der Straßen** reicht die Datenlage; für **Dachausrichtung,
Verschattung und kWh** reicht sie nicht. Wer echte Solarpotenziale braucht,
müsste das Berliner LoD2-Gebäudemodell und ein Geländemodell ergänzen —
das ist ein eigenes Datenprojekt, nicht Teil dieser Demo.

### Score-Begründung in der UI

`score_breakdown` wird mitgespeichert, damit die App erklären kann, **warum**
ein Revier empfohlen wird. Das Revier-Sheet zeigt die Faktoren als Balken,
die Datenlage und den Satz: „Heuristik aus OpenStreetMap-Daten. Keine
Ertrags- oder Erfolgsprognose.“

---

## 4. Reviere & Ringe

- Zielgröße eines Reviers ist eine **Laufdauer von rund 105 Minuten**
  (Grenze 140), nicht eine Zahl von Adressen.
- Ein Revier wächst **kompakt**: vom besten freien Abschnitt aus immer zum
  nächstgelegenen Nachbarn, eine angefangene Straße zuerst fertig
  (`sameStreetBonus`), der Score verschiebt nur noch leicht
  (`districtScorePull`). Mehr als `districtMaxRadiusM` vom Mittelpunkt
  entfernt wird nichts mehr aufgenommen.
- Ringe um den **Gebietsmittelpunkt**: `0–1 km`, `1–3 km`, `3–7 km`,
  `7–15 km`, `über 15 km`.
- Vorschlags-Reihenfolge: **Potenzial zuerst**, Entfernung als Tiebreaker.
  Die Ringe waren für einen einzelnen Verteiler gedacht, der von zu Hause
  losläuft; ein Solar-Team fährt gezielt die besten Gebiete an. Ein Revier
  mit Score 80 lohnt auch 10 km Anfahrt. Die Ringe bleiben als Filter und
  Abdeckungs-Übersicht erhalten.
- Reviere unter einem Drittel der Ziel-Dauer rutschen ans Ende — für die
  lohnt die Anfahrt nicht.
- `est_minutes` = Laufzeit (4,5 km/h) + 25 s pro Adresse, gerechnet auf die
  **Rundkurs-Länge**. Nach dem Zuschnitt rechnet `refreshRoutes()` jedes
  Revier einmal durch und schreibt die echten Werte.

---

## 5. Routen-Optimierung

Rundkurs durch ein Revier, der jedes Segment mindestens einmal abdeckt
(Rural-Postman-Problem). Pragmatischer Ansatz:

1. Straßengraph aufbauen (Knoten = Kreuzungen, Endpunkte mit 18 m Toleranz
   zusammengefasst) — aus den Revier-Abschnitten **und den Straßen
   dazwischen** im Umkreis von 300 m.
2. Die Pflicht-Abschnitte über kürzeste Wege zu einem Netz verbinden.
3. Knoten mit ungeradem Grad paarweise über kürzeste Wege verbinden
   (Greedy-Matching) → Graph wird eulersch.
4. Euler-Tour (Hierholzer) ab dem Punkt, der dem Gebietsmittelpunkt am
   nächsten liegt. Der Einstieg ist bewusst fix: vom aktuellen Standort aus
   geplant änderte der Rundkurs mitten im Lauf seine Form.
5. Ergebnis als geordnete Segment-Liste + Gesamt-GeoJSON-Linie, dazu die
   Aufteilung in Verteilstrecke, Verbindungsweg und Doppelweg.

Für Reviere dieser Größe läuft das in Millisekunden und braucht keine API.

---

## 6. GPS-Auto-Erkennung

Während eines Laufs: `watchPosition` mit `enableHighAccuracy`, Punkte werden
gepuffert und alle 15 s an den Server geschickt (offline-tolerant via Queue
im `localStorage`).

Ein Segment gilt als **erledigt**, wenn:

- GPS-Punkte mit `accuracy ≤ 30 m` innerhalb von **25 m** zur Segment-Linie liegen,
- und diese Punkte ≥ **60 %** der Segmentlänge abdecken (Projektion auf die Linie).

Zwischen 25 % und 60 % → `partial`. Am Laufende sieht man die Erkennung als
Checkliste und kann jeden Eintrag umschalten.

Die Abdeckung wird **nicht über die Zahl der Punkte** gemessen, sondern über
Fächer von 20 m entlang der Linie: sonst meldete eine Minute Stehenbleiben an
einer Haustür eine ganze Straße als erledigt.

Die Erkennung wird bei jedem Paket **aus dem gesamten Track neu gerechnet**
statt fortgeschrieben. Das hält das Ergebnis unabhängig davon, in welcher
Reihenfolge und wie oft die Queue sendet. Hand-Korrekturen (`source=manual`)
bleiben dabei stehen.

Erst der Abschluss des Laufs schreibt die Erkennung in `segment.status` —
währenddessen ist sie ein Vorschlag und nur auf der Karte eingefärbt.

**Der Beenden-Knopf wartet nie auf das Netz.** Das Abschluss-Sheet geht sofort
auf, die letzten Punkte werden im Hintergrund nachgereicht und die Liste
ergänzt sich. Am Ende eines Laufs steht man oft genug in einem Funkloch.

---

## 7. Screens

**Tab-Bar unten:** Karte · Reviere · Lauf · Berichte

### Karte
Vollbild-MapLibre. Segmented Control oben für Standard/Satellit/Hybrid.
Segmente farbcodiert (offen / teilweise / erledigt / gesperrt), optionales
Score-Heatmap-Overlay. Tap auf ein Segment → ziehbares Bottom-Sheet mit
Details, Score-Begründung, Datenlage und Status-Umschaltung.

### Reviere
Karten-Liste „Als nächstes dran“ mit Mini-Map, Adressen, Score, Datenlage,
Entfernung und geschätzter Dauer. Button „Lauf starten“.

### Lauf
Live-Karte mit Route und zurückgelegtem Track. Großer Flyer-Zähler
(`+1 / +10`, Haptik), Timer, Pause/Fortsetzen. Abschluss-Formular:
Flyer verteilt, Notiz, Wetter, Korrektur der Segment-Erkennung.

### Berichte
Oben das Dashboard mit umschaltbarem Zeitraum (7 Tage / 30 Tage / Gesamt):
verteilte Flyer, Läufe, Dauer, Strecke, Flyer/h, erreichte Adressen, der
Flyer/h-Verlauf als Sparkline, die Abdeckung je Ring und die besten Reviere.
Darunter die Läufe chronologisch.

Ein Lauf öffnet seinen Bericht: Kartenbild mit gelaufenen Abschnitten und
GPS-Spur, Kennzahlen, Zeitraum, Wetter, Notiz, Straßenliste — und der
PDF-Export. Nach dem Abschluss eines Laufs landet man direkt dort; das
Ergebnis des Laufs ist der Bericht, nicht die Liste.

**Flyer/h ist die Leitzahl.** Sie ist über Reviere hinweg vergleichbar und
sagt dem Auftraggeber mehr als eine Gesamtsumme. „Adressen erreicht“ zählt
teilweise gelaufene Abschnitte halb — wie die Abdeckung.

---

## 8. Design-Prinzipien (verbindlich)

Grundlage ist das `apple-design`-Skill — *Designing Fluid Interfaces* (WWDC 2018)
und *Principles of Great Design* (WWDC 2026), übersetzt auf Web.

- **Federn statt Transitions** für alles Gestengesteuerte. Default
  `bounce: 0` / `duration: 0.4`; Bounce `0.2` nur nach einem Flick.
  Sheets: `bounce 0.2 / 0.3`.
- **Interruptibility:** jede Animation startet vom *aktuellen* Bildschirmwert
  und ist jederzeit greifbar und umkehrbar. Kein Input-Lockout.
- **Feedback auf Pointer-Down**, kontinuierlich während der Geste, 1:1-Tracking
  mit Pointer-Capture und Respekt für den Greif-Offset.
- **Momentum-Projektion** beim Sheet-Release:
  `current + (v/1000)·0.998/(1−0.998)` → nächster Snap-Point, dann
  Velocity-Handoff an die Feder.
- **Rubber-Banding** an Sheet-Grenzen statt harter Stops.
- **Translucent Chrome:** `backdrop-filter: blur(20px) saturate(180%)`,
  Inhalt scrollt darunter. Scroll-Edge-Fades statt 1px-Divider.
- **Typografie:** System-Font-Stack, Tracking größenabhängig
  (Display `-0.02em`, Body `0`), Leading invers zur Größe, Abstände in `rem`.
- **Dark Mode** gleichwertig (Abendläufe im Winter).
- **`prefers-reduced-motion` / `-transparency` / `-contrast`** respektiert.
- **Einhändige Bedienung:** Touch-Targets ≥ 44 px, primäre Aktionen im
  unteren Bildschirmdrittel.
- **Haptik** nur an bedeutsamen Momenten (Flyer-Zähler, Segment erledigt,
  Lauf beendet) via Vibration-API, auf demselben Frame wie Visuals.

### Design-Tokens

```
Radien      Karte 16px · Sheet 20px (oben) · Button 12px · Pill 999px
Spacing     4 / 8 / 12 / 16 / 20 / 24 / 32 / 48  (in rem)
Akzent      Sonnen-Blau oklch(0.62 0.17 251)
Status      offen #8E8E93 · teilweise #FF9F0A · erledigt #30D158 · gesperrt #FF453A
```

---

## 9. Technik

```
Next.js (App Router, TypeScript)  — Frontend + API-Routes in einem Projekt
MapLibre GL JS                    — Karte, MapTiler-Tiles
Motion (motion/react)             — Federn, Sheets, Gesten
Tailwind CSS v4                   — Design-Tokens
SQLite + Drizzle ORM              — eine Datei, kein Setup
osm-pbf-parser-node               — Geofabrik-Auszug streamend einlesen
Puppeteer                         — PDF-Berichte und Selbstkontrolle
```

### PDF-Export

Der Bericht ist kein eigenes Dokumentformat, sondern die Seite `/druck/[id]`,
die `GET /api/walks/[id]/pdf` in einem Headless-Browser öffnet und druckt.
Das hat zwei Gründe: das Kartenbild steckt mit im Bericht, und das Layout ist
dasselbe HTML, das man am Bildschirm prüfen kann.

- Die Karte ersetzt sich nach dem Zeichnen selbst durch ein PNG
  (`canvasContextAttributes.preserveDrawingBuffer`) und meldet
  `window.__sfPrintReady`. Ein WebGL-Canvas landet im Ausdruck sonst leer.
- Die Fußzeile steht im **Seitenrand** (`footerTemplate`), nicht im Fluss —
  als letztes Element schob sie bei langen Berichten eine fast leere zweite
  Seite nach.
- Ein Browser dient mehreren Berichten und schaltet nach fünf Minuten Ruhe ab.
  Chrome zu starten kostet rund drei Sekunden.
- Ein Bericht dauert rund zehn Sekunden und wiegt rund 1,5 MB. Die Zeit geht
  fast vollständig in das Laden der Satellitenkacheln; die Auflösung zu
  senken bringt nichts.

### Offline

Ein Wohngebiet hat Funklöcher, und ein Lauf dauert zwei Stunden. Drei
Schichten halten das durch:

1. **GPS-Punkte** liegen im `localStorage` und gehen im 15-Sekunden-Takt raus
   (`useTracker`). Sie fliegen erst nach bestätigtem Empfang aus der Queue.
   Kommt das Netz zurück oder die App aus dem Hintergrund, wird sofort
   gesendet statt auf den Takt zu warten.
2. **Der Service Worker** (`public/sw.js`) hält App-Hülle, Kartenkacheln und
   die letzten API-Antworten. Schreibende Aufrufe und `/api/walks/active`
   fasst er nicht an — ein veralteter Lauf-Zustand wäre schlimmer als keiner.
3. **Der Beenden-Knopf** wartet nie auf das Netz (siehe Abschnitt 6).

Der Service Worker wird nur im **Produktionsmodus** angemeldet: ein Cache
über `_next/static` legt das Hot-Reloading lahm.

---

## 10. Betrieb

```bash
npm run preview        # bauen und im Produktionsmodus starten
npm run dev            # Entwicklung, kein Service Worker
npm run import:osm     # OSM-Auszug einlesen, Scores und Reviere berechnen
npm run recluster      # nur die Reviere neu zuschneiden (Sekunden)
npm run icons          # Manifest-Icons aus src/app/icon.svg erzeugen
npm run tailscale      # tailscale serve --bg https / http://localhost:3100
```

Der Produktionsmodus ist nicht Kosmetik: im Dev-Modus braucht der erste
Aufruf eines Screens 15 bis 20 Sekunden, im Produktionsmodus 20 Millisekunden.

`FLYER_DB` und `FLYER_DIST_DIR` zeigen auf eine andere Datenbank und ein
anderes Build-Verzeichnis. Damit läuft eine zweite Instanz gegen eine Kopie,
ohne die echte Lauf-Historie anzufassen — so werden die Endpunkte geprüft.
`FLYER_SELF_URL` sagt dem PDF-Druck, unter welcher Adresse er die App selbst
erreicht.

HTTPS über `tailscale serve` ist **Pflicht**, sonst verweigert der mobile
Browser die Standortfreigabe und den Service Worker (beides braucht einen
Secure Context).

---

## 11. Demo & Hosting

Die **Vollversion** bleibt self-hosted: SQLite, lokaler OSM-Import,
Puppeteer. So kann jede Stadt mit eigenem PBF-Auszug betrieben werden.

Die **öffentliche Demo** ist eine kleine, getrennte Instanz:

- nur Berlin-Steglitz/Zehlendorf, vorberechnete Daten als
  `demo/sonnenflyer-demo.db` (~11 MB),
- `DEMO_MODE=1`: der Snapshot wird beim ersten Zugriff nach `/tmp` kopiert
  und ist dort schreibbar; die ausgelieferte Datei bleibt unangetastet,
- Lese-Endpunkte liegen an der Edge; ein Demo-Lauf ist bewusst flüchtig und
  beginnt bei einem Kaltstart wieder mit den Beispiel-Läufen,
- PDF über den Browser-Druck statt Puppeteer.

Damit braucht die Demo keine externe Datenbank. Die Vollversion behält
SQLite und den lokalen OSM-Import.

### Free-Tarif-Grenzen

Vercel Hobby: 1 Mio. CDN-Requests, 100 GB Transfer, 1 Mio. Function-Aufrufe,
4 h aktive CPU pro Monat. Hobby kann keine zusätzliche Nutzung kaufen — bei
Überschreitung wird gedeckelt, es entsteht keine Rechnung. Bot-Schutz und
DDoS-Mitigation sind inklusive.

Deshalb: Lese-Endpunkte cachen, Berlin-Daten vorberechnen, Schreiblast
vermeiden. Dann bleibt die Demo dauerhaft im kostenlosen Rahmen.

---

## 12. Daten & Lizenz

- **Code:** MIT (siehe `LICENSE`).
- **Straßen, Gebäude, Adressen, Flächennutzung:** OpenStreetMap, ODbL.
  Attribution im Kartenbild und im README.
- **Kartenkacheln:** MapTiler (Free-Key) bzw. OpenStreetMap-Rasterkacheln.
  Attribution wird von MapLibre eingeblendet.
- **Demo-Daten:** aus OpenStreetMap abgeleitet; die Datenbank wird nicht
  mit dem Code ausgeliefert, sondern beim Import erzeugt.

---

## 13. Phasen

| Phase | Inhalt | Stand |
|---|---|---|
| **1** | Projekt-Setup, Design-System, DB-Schema, OSM-Import mit Scoring, Karte mit Standard/Satellit/Hybrid, Segmente farbcodiert, Bottom-Sheet, manuelles Abhaken | fertig |
| **2** | Reviere + Ring-Logik, Vorschlagsliste, Routen-Optimierung | fertig |
| **3** | Lauf-Modus: GPS-Tracking, Auto-Erkennung, Flyer-Zähler, Abschluss-Formular | fertig |
| **4** | Berichte, Dashboard, PDF-Export | fertig |
| **5** | PWA-Feinschliff, Offline-Queue, Haptik, Politur | fertig |
| **6** | Rebrand auf SonnenFlyer, Berlin-Daten, Score-Confidence, Demo-Instanz | fertig |
| **7** | Hosting der Demo (Vercel), Domain, finale Screenshots | offen |