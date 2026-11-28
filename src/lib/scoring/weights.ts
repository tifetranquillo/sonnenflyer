/**
 * Alle Stellschrauben des Potenzial-Scores. Änderungen hier wirken nach
 * einem erneuten OSM-Import auf alle Abschnitte.
 */

export const WEIGHTS = {
  singleFamily: 0.34,
  buildingSize: 0.22,
  density: 0.22,
  levels: 0.11,
  residentialPurity: 0.11,
} as const;

export type ScoreFactor = keyof typeof WEIGHTS;

/** Gebäudetypen, gewichtet nach Solar-Eignung (Eigentum + eigenes Dach). */
export const BUILDING_VALUE: Record<string, number> = {
  house: 1,
  detached: 1,
  semidetached_house: 0.85,
  bungalow: 1,
  farm: 0.9,
  terrace: 0.6,
  residential: 0.35,
  dormitory: 0.1,
  apartments: 0.05,
  yes: 0.4,
};

/**
 * Gebäude, die kein Haushalt und kein Solar-Lead sind. Adressen an diesen
 * Gebäuden werden weiterhin gesammelt, die Bebauungs-Kennzahlen aber nicht
 * verzerrt.
 */
export const IGNORED_BUILDINGS = new Set([
  // Nebengebäude
  "garage",
  "garages",
  "shed",
  "carport",
  "roof",
  "greenhouse",
  "hut",
  "bunker",
  "container",
  "silo",
  "tank",
  "storage_tank",
  "transformer_tower",
  "service",
  "ruins",
  "construction",
  "no",
  // Kleingärten und Landwirtschaft
  "allotment_house",
  "allotment",
  "farm_auxiliary",
  "barn",
  "stable",
  "cowshed",
  "sty",
  "warehouse",
  // Nicht-Wohnen
  "commercial",
  "industrial",
  "retail",
  "office",
  "school",
  "church",
  "chapel",
  "hospital",
  "hotel",
  "public",
  "civic",
  "government",
  "university",
  "kindergarten",
  "train_station",
  "transportation",
  "parking",
]);

/** Straßentypen, die überhaupt beflyert werden. */
export const WALKABLE_HIGHWAYS = new Set([
  "residential",
  "living_street",
  "unclassified",
  "tertiary",
  "secondary",
  "pedestrian",
  "service",
]);

/** Abschläge für Straßentypen mit wenig Laufqualität. */
export const HIGHWAY_PENALTY: Record<string, number> = {
  secondary: 0.75,
  tertiary: 0.9,
  service: 0.85,
  unclassified: 0.95,
  residential: 1,
  living_street: 1,
  pedestrian: 1,
};

export const TUNING = {
  /** Grundfläche in m², ab der ein Dach als voll bewertet wird. */
  buildingAreaPlateauM2: 200,
  buildingAreaFloorM2: 60,

  /** Haushalte pro 100 m, ab denen die Dichte als optimal gilt. */
  densityPlateauPer100m: 8,

  /** Etagen: ab hier fällt die Bewertung ab. */
  idealLevels: 1.5,
  maxLevels: 4,

  /**
   * Ableitung für `building=yes`/`residential`, wo die Bauart fehlt:
   * viele Etagen sprechen für ein Mehrfamilienhaus, wenige Etagen plus
   * große Grundfläche für ein Einfamilienhaus.
   */
  genericHighRiseMinLevels: 4,
  genericLowRiseMaxLevels: 2,
  genericHouseMinAreaM2: 80,
  genericHouseValue: 0.8,
  genericApartmentValue: 0.15,
  genericDefaultValue: 0.4,

  /**
   * Ab dieser Zahl an Haushalten bekommt ein Abschnitt den vollen Score.
   * Darunter wird gedämpft: ein Stichweg mit vier Häusern kann rechnerisch
   * perfekt dicht sein und ist trotzdem kein Ziel, weil der Laufweg pro
   * Flyer zu hoch ist.
   */
  fullCreditHouses: 8,
  /** Restanteil des Scores, der auch ohne Masse erhalten bleibt. */
  substanceFloor: 0.55,

  /** Laufgeschwindigkeit beim Verteilen in km/h. */
  walkSpeedKmh: 4.5,
  /** Zusatzzeit pro Haushalt in Sekunden. */
  secondsPerHouse: 25,

  /** GPS-Punkte mit schlechterer Genauigkeit werden verworfen. */
  gpsMaxAccuracyM: 30,
  /** Abstand, bis zu dem ein Punkt noch zu einem Abschnitt gehört. */
  gpsMatchRadiusM: 25,
  /** Ab dieser Abdeckung gilt ein Abschnitt als abgegangen. */
  gpsDonePct: 60,
  /** Darunter gilt er als teilweise erledigt. */
  gpsPartialPct: 25,
  /** Punkte näher als das am Vorgänger werden nicht gespeichert. */
  gpsMinStepM: 4,

  /**
   * Zielgröße eines Reviers als Laufdauer. Haushalte sind das falsche Maß:
   * 200 Haushalte sind in einer dichten Siedlung in anderthalb Stunden
   * verteilt und in einem weitläufigen Viertel in dreien.
   */
  districtTargetMinutes: 105,
  districtMaxMinutes: 140,
  districtMinMinutes: 40,
  /**
   * Wie viel länger der Rundkurs ist als die reine Verteilstrecke —
   * Verbindungswege und Sackgassen, die zweimal gelaufen werden. Aus den
   * tatsächlich berechneten Routen gemessen (Verteilanteil rund 58 %).
   */
  routeDetourFactor: 1.7,
  /**
   * Maximaler Abstand eines Abschnitts vom Revier-Mittelpunkt. Ohne diese
   * Grenze saugt ein Revier auch weit abliegende Straßen an und man läuft
   * mehr Verbindungsweg als Verteilstrecke.
   */
  districtMaxRadiusM: 320,
  /** Maximaler Abstand, über den Segmente noch zum selben Revier gehören. */
  districtLinkM: 180,
  /**
   * Abstandsrabatt für einen Abschnitt derselben Straße. Deutlich unter 1,
   * damit eine angefangene Straße zuerst fertig wird — so läuft man sie in
   * einem Zug statt zweimal hin und zurück.
   */
  sameStreetBonus: 0.2,
  /**
   * Wie stark der Score das Wachstum noch beeinflusst. Hoch gesetzt würde er
   * die Kompaktheit wieder zerstören.
   */
  districtScorePull: 0.15,
} as const;

/**
 * Solar-Wert eines Gebäudes. `building=yes` ist in OSM der Normalfall; ohne
 * diese Ableitung würde fast die Hälfte der Berliner Gebäude pauschal mit
 * 0,4 bewertet. Etagen und Grundfläche sind die belastbarsten Ersatzsignale.
 */
export function buildingSolarValue(
  type: string,
  levels: number | null,
  areaM2: number,
): number {
  if (type === "yes" || type === "residential") {
    if (levels !== null) {
      if (levels >= TUNING.genericHighRiseMinLevels) return TUNING.genericApartmentValue;
      if (levels <= TUNING.genericLowRiseMaxLevels && areaM2 >= TUNING.genericHouseMinAreaM2) {
        return TUNING.genericHouseValue;
      }
      return TUNING.genericDefaultValue;
    }
    if (areaM2 >= TUNING.genericHouseMinAreaM2) {
      return TUNING.genericHouseValue * 0.85;
    }
    return TUNING.genericDefaultValue;
  }

  return BUILDING_VALUE[type] ?? TUNING.genericDefaultValue;
}