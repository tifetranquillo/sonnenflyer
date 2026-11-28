/**
 * Packt die lokale Demo-Datenbank in eine einzelne, WAL-freie Datei für die
 * gehostete Instanz. `VACUUM INTO` erzeugt eine saubere Kopie ohne -wal/-shm.
 *
 *   npm run demo:pack
 */
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";

const source = process.env.FLYER_DB ?? "data/demo.db";
const target = "demo/sonnenflyer-demo.db";

if (!existsSync(source)) {
  console.error(
    `Quelle fehlt: ${source}\n` +
      "Erst data/sonnenflyer.db nach data/demo.db kopieren und seed-walks laufen lassen.",
  );
  process.exit(1);
}

mkdirSync(dirname(target), { recursive: true });
if (existsSync(target)) rmSync(target);

const db = new Database(source);
db.exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`);
db.close();

console.log(`${source} → ${target}`);