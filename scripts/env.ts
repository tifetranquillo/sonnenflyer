import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { AREAS, type Area } from "@/lib/areas";

/**
 * Lädt `.env.local` bzw. `.env`, damit CLI-Skripte dieselben Werte wie Next
 * nutzen, und liefert das ausgewählte Gebiet.
 */
export function loadEnv(): Area {
  for (const file of [".env.local", ".env"]) {
    const path = resolve(process.cwd(), file);
    if (existsSync(path)) process.loadEnvFile(path);
  }

  const id = process.env.AREA_ID ?? process.env.NEXT_PUBLIC_AREA_ID ?? "berlin";
  const area = AREAS[id];

  if (!area) {
    throw new Error(
      `Gebiet "${id}" fehlt in src/lib/areas.ts (bekannt: ${Object.keys(AREAS).join(", ")})`,
    );
  }
  return area;
}