import { HIGHWAY_PENALTY, TUNING, WEIGHTS } from "./weights";

export type BuildingMix = Record<string, number>;

export type ScoreInput = {
  highway: string;
  lengthM: number;
  houseCount: number;
  /** Summe der Solar-Werte aller zugeordneten Gebäude. */
  buildingValueSum: number;
  buildingCount: number;
  /** Gebäude mit spezifischem Typ (nicht `building=yes`/`residential`). */
  specificBuildingCount: number;
  /** Gebäude mit `building:levels`. */
  levelsCount: number;
  /** Gebäude mit `roof:shape`. */
  roofShapeCount: number;
  avgBuildingAreaM2: number;
  avgLevels: number;
  /** Anteil der Gebäude, die in reinem Wohn-Landuse liegen, 0..1 */
  residentialPurity: number;
};

export type ScoreBreakdown = Record<string, number>;

/** Wie gut die Datenlage den Score trägt, jeweils 0..1. */
export type ScoreCoverage = {
  addresses: number;
  type: number;
  levels: number;
  roofShape: number;
};

export type ScoreResult = {
  score: number;
  /** 0–100: wie gut die Datenlage den Score trägt. */
  confidence: number;
  breakdown: ScoreBreakdown;
  coverage: ScoreCoverage;
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

function ramp(value: number, floor: number, plateau: number) {
  if (plateau === floor) return value >= plateau ? 1 : 0;
  return clamp01((value - floor) / (plateau - floor));
}

function levelsFactor(avgLevels: number): number {
  if (avgLevels <= 0) return 0.5;
  if (avgLevels <= TUNING.idealLevels) return 1;
  return clamp01(
    1 - (avgLevels - TUNING.idealLevels) / (TUNING.maxLevels - TUNING.idealLevels),
  );
}

export function computeScore(input: ScoreInput): ScoreResult {
  const singleFamily =
    input.buildingCount > 0
      ? clamp01(input.buildingValueSum / input.buildingCount)
      : 0;

  const breakdown: ScoreBreakdown = {
    singleFamily,
    buildingSize: ramp(
      input.avgBuildingAreaM2,
      TUNING.buildingAreaFloorM2,
      TUNING.buildingAreaPlateauM2,
    ),
    density: ramp(
      input.lengthM > 0 ? (input.houseCount / input.lengthM) * 100 : 0,
      0,
      TUNING.densityPlateauPer100m,
    ),
    levels: levelsFactor(input.avgLevels),
    residentialPurity: clamp01(input.residentialPurity),
  };

  let raw = 0;
  for (const [factor, weight] of Object.entries(WEIGHTS)) {
    raw += breakdown[factor] * weight;
  }

  raw *= HIGHWAY_PENALTY[input.highway] ?? 0.8;

  // Masse zählt: ein kurzer Stichweg mit vier Häusern punktet bei Dichte und
  // Bebauung voll, lohnt den Weg aber nicht.
  const substance = ramp(input.houseCount, 0, TUNING.fullCreditHouses);
  breakdown.substance = substance;
  raw *= TUNING.substanceFloor + (1 - TUNING.substanceFloor) * substance;

  // Confidence: Adressen sind das stärkste Signal, danach die Gebäudetypen.
  // Kleine Abschnitte werden gedämpft, weil ein einzelnes Gebäude wenig über
  // die Straße sagt.
  const coverage: ScoreCoverage = {
    addresses: input.houseCount > 0 ? 1 : 0,
    type:
      input.buildingCount > 0
        ? clamp01(input.specificBuildingCount / input.buildingCount)
        : 0,
    levels:
      input.buildingCount > 0
        ? clamp01(input.levelsCount / input.buildingCount)
        : 0,
    roofShape:
      input.buildingCount > 0
        ? clamp01(input.roofShapeCount / input.buildingCount)
        : 0,
  };
  const sample = clamp01((input.houseCount + 1) / 4);
  const confidence = Math.round(
    clamp01(
      coverage.addresses * 0.4 +
        coverage.type * 0.3 +
        coverage.levels * 0.2 +
        coverage.roofShape * 0.1,
    ) *
      sample *
      100,
  );

  // Für spätere Neuberechnungen ohne erneuten OSM-Import.
  breakdown.dataAddresses = coverage.addresses;
  breakdown.dataType = coverage.type;
  breakdown.dataLevels = coverage.levels;
  breakdown.dataRoof = coverage.roofShape;

  return {
    score: Math.round(clamp01(raw) * 100),
    confidence,
    breakdown,
    coverage,
  };
}

export function estimateMinutes(lengthM: number, houseCount: number): number {
  const walkS = (lengthM / 1000 / TUNING.walkSpeedKmh) * 3600;
  return Math.round((walkS + houseCount * TUNING.secondsPerHouse) / 60);
}

export const SCORE_LABELS: Record<string, string> = {
  singleFamily: "Einfamilienhäuser",
  buildingSize: "Dachfläche",
  density: "Adressdichte",
  levels: "Geschossigkeit",
  residentialPurity: "Wohnlage",
  substance: "Genug Adressen",
};

/**
 * Kurztext für die Datenlage. Wird in Karte und Revier-Sheet angezeigt,
 * damit der Score nicht als Messwert missverstanden wird.
 */
export function confidenceLabel(confidence: number): string {
  if (confidence >= 70) return "Datenlage gut";
  if (confidence >= 40) return "Datenlage mittel";
  return "Datenlage dünn";
}