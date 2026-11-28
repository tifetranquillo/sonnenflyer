/**
 * Die Gebiete, für die Daten vorliegen. Ein Gebiet ist bewusst mehr als ein
 * Mittelpunkt: es bestimmt den OSM-Auszug, den Import-Radius und die Ringe,
 * nach denen Reviere sortiert werden.
 *
 * Für eine eigene Stadt genügt ein weiterer Eintrag hier. `AREA_ID` wählt ihn
 * serverseitig, `NEXT_PUBLIC_AREA_ID` muss denselben Wert haben, damit auch
 * der Browser denselben Mittelpunkt und dieselbe Stadt sieht.
 */
export type Area = {
  id: string;
  /** Anzeigename, etwa "Berlin". */
  name: string;
  /** Stadt für die Adress-Labels; wird in Listen nicht wiederholt. */
  city: string;
  lat: number;
  lng: number;
  /** Radius des Einsatzgebiets in Metern. */
  radiusM: number;
  /**
   * Optionaler Startausschnitt der Karte. Der Mittelpunkt bleibt der Bezug
   * für Ringe und Routen; die Demo startet damit direkt in einem
   * aussagekräftigen Revier.
   */
  view?: { lat: number; lng: number; zoom: number };
  pbfUrl: string;
  pbfFile: string;
};

export const AREAS: Record<string, Area> = {
  berlin: {
    id: "berlin",
    name: "Berlin",
    city: "Berlin",
    lat: 52.52,
    lng: 13.405,
    radiusM: 15000,
    view: { lat: 52.4612, lng: 13.5938, zoom: 14.5 },
    pbfUrl: "https://download.geofabrik.de/europe/germany/berlin-latest.osm.pbf",
    pbfFile: "data/osm/berlin-latest.osm.pbf",
  },
  /**
   * Demo-Gebiet: der Südwesten Berlins mit den stärksten Einfamilienhaus-
   * und Villenlagen (Zehlendorf, Dahlem, Grunewald, Lichterfelde). Kleiner
   * Snapshot, passt sicher in das Vercel-Bundle.
   */
  "berlin-steglitz": {
    id: "berlin-steglitz",
    name: "Berlin",
    city: "Berlin",
    lat: 52.456,
    lng: 13.32,
    radiusM: 7000,
    view: { lat: 52.4933, lng: 13.2615, zoom: 14.5 },
    pbfUrl: "https://download.geofabrik.de/europe/germany/berlin-latest.osm.pbf",
    pbfFile: "data/osm/berlin-latest.osm.pbf",
  },
};

export const AREA_ID =
  process.env.NEXT_PUBLIC_AREA_ID ?? process.env.AREA_ID ?? "berlin";

export const AREA: Area = AREAS[AREA_ID] ?? AREAS.berlin;