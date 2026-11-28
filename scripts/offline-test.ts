/**
 * Prüft, ob die App ohne Netz weiterläuft. Setzt eine **Produktions-Instanz**
 * voraus — im Dev-Modus wird der Service Worker absichtlich nicht angemeldet.
 *
 *   $env:FLYER_DIST_DIR=".next-build"; npm run build
 *   $env:FLYER_DB="data/test.db"; npm exec -- next start -p 3102
 *   npx tsx scripts/offline-test.ts 3102
 */
import puppeteer, { type Page } from "puppeteer";

const PORT = process.argv[2] ?? "3102";
const BASE = `http://localhost:${PORT}`;

/** Sichtbarer Text einer Seite, auf eine Zeile gebracht. */
async function textOf(page: Page): Promise<string> {
  return page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").trim());
}

async function main() {
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });

    console.log(`Prüfe ${BASE}\n`);

    await page.goto(`${BASE}/`, { waitUntil: "networkidle2", timeout: 60_000 });

    const controlled = await page
      .waitForFunction(() => navigator.serviceWorker.controller !== null, {
        timeout: 20_000,
      })
      .then(() => true)
      .catch(() => false);
    console.log(`1. Service Worker aktiv: ${controlled ? "ja" : "NEIN"}`);
    if (!controlled) {
      console.log("   (läuft die Instanz im Produktionsmodus?)");
      process.exitCode = 1;
      return;
    }

    // Die Screens einmal besuchen, damit Seiten und Antworten im Cache landen.
    for (const path of ["/", "/reviere", "/berichte", "/lauf"]) {
      await page.goto(BASE + path, { waitUntil: "networkidle2", timeout: 60_000 });
      // Die Karte braucht einen Moment, bis die Kacheln durch sind.
      await new Promise((r) => setTimeout(r, path === "/" ? 7000 : 2500));
    }
    console.log("2. Screens einmal geladen, Caches gefüllt");

    const caches = await page.evaluate(async () => {
      const names = await window.caches.keys();
      const out: Record<string, number> = {};
      for (const name of names) {
        out[name] = (await (await window.caches.open(name)).keys()).length;
      }
      return out;
    });
    console.log("   Caches: " + JSON.stringify(caches));

    await page.setOfflineMode(true);
    console.log("\n3. Netz abgeschaltet");

    for (const path of ["/reviere", "/berichte", "/"]) {
      await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 40_000 });
      await new Promise((r) => setTimeout(r, 3000));
      const text = await textOf(page);
      const ok = !text.startsWith("Kein Netz") && text.length > 40;
      console.log(
        `   ${path.padEnd(10)} ${ok ? "trägt" : "FÄLLT AUS"}  „${text.slice(0, 72)}…"`,
      );
    }

    const pill = await page
      .waitForFunction(
        () => document.body.innerText.includes("Offline —"),
        { timeout: 8000 },
      )
      .then(() => true)
      .catch(() => false);
    console.log(`   Offline-Hinweis sichtbar: ${pill ? "ja" : "NEIN"}`);
    await page.screenshot({ path: "shot-offline.png" });

    const offline = await page.evaluate(() =>
      fetch("/api/walks/active")
        .then(() => "antwortet")
        .catch(() => "scheitert (erwartet)"),
    );
    console.log(`   Live-Endpunkt ohne Netz: ${offline}`);

    await page.setOfflineMode(false);
    await page.goto(`${BASE}/berichte`, { waitUntil: "networkidle2", timeout: 60_000 });
    await new Promise((r) => setTimeout(r, 2500));
    console.log(`\n4. Mit Netz wieder: „${(await textOf(page)).slice(0, 72)}…"`);
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error("\nFEHLGESCHLAGEN:", e);
  process.exit(1);
});
