import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

/**
 * Die Vollversion arbeitet direkt auf `data/sonnenflyer.db`.
 *
 * Die gehostete Demo läuft auf einem read-only Dateisystem. Dort wird der
 * vorbereitete Snapshot beim Start nach `/tmp` kopiert; dort ist er
 * schreibbar, sodass ein Demo-Lauf innerhalb derselben Instanz funktioniert.
 * Bei einem Kaltstart beginnt die Demo wieder mit den Beispiel-Läufen. Die
 * Kopie wird bei jedem Prozessstart erneuert, damit ein neuer Snapshot nicht
 * hinter einer alten Temp-Datei hängen bleibt.
 */
const IS_DEMO = process.env.DEMO_MODE === "1";

const SOURCE_PATH = resolve(
  process.cwd(),
  process.env.FLYER_DB ?? "data/sonnenflyer.db",
);

const DB_PATH = IS_DEMO ? join(tmpdir(), "sonnenflyer-demo.db") : SOURCE_PATH;

/**
 * `FLYER_DB` erlaubt es, gegen eine Kopie zu arbeiten — etwa um Endpunkte zu
 * testen, ohne die echte Lauf-Historie in `data/sonnenflyer.db` anzufassen.
 */
function createClient() {
  if (IS_DEMO) {
    if (!existsSync(SOURCE_PATH)) {
      throw new Error(
        `Demo-Datenbank fehlt: ${SOURCE_PATH}\n` +
          "Mit `npm run demo:pack` aus data/demo-source.db erzeugen.",
      );
    }
    mkdirSync(dirname(DB_PATH), { recursive: true });
    copyFileSync(SOURCE_PATH, DB_PATH);
  } else {
    mkdirSync(dirname(DB_PATH), { recursive: true });
  }

  const sqlite = new Database(DB_PATH);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}

const globalForDb = globalThis as unknown as {
  flyerDb?: ReturnType<typeof createClient>;
};

export const db = globalForDb.flyerDb ?? createClient();

if (process.env.NODE_ENV !== "production") globalForDb.flyerDb = db;

export { schema };