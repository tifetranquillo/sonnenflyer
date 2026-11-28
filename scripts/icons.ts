/**
 * Erzeugt die PNG-Icons für das Web-App-Manifest aus `src/app/icon.svg`.
 *
 *   npx tsx scripts/icons.ts
 *
 * iOS akzeptiert kein SVG als Home-Screen-Icon, und Android braucht für den
 * „maskable"-Zweck ein Motiv mit Rand. Beides entsteht hier aus einer Quelle,
 * damit das Icon nur an einer Stelle gepflegt werden muss.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";

const source = readFileSync("src/app/icon.svg", "utf8");

const TARGETS = [
  { file: "icon-192.png", size: 192, safe: 0 },
  { file: "icon-512.png", size: 512, safe: 0 },
  // Android schneidet bis zu 10 % am Rand weg; das Motiv zieht sich zurück.
  { file: "icon-maskable-512.png", size: 512, safe: 0.12 },
  { file: "apple-touch-icon.png", size: 180, safe: 0 },
  // Browser fragen unabhängig vom <link rel="icon"> nach /favicon.ico.
  { file: "favicon.ico", size: 32, safe: 0 },
];

async function main() {
  mkdirSync("public", { recursive: true });

  const browser = await puppeteer.launch({ headless: true });
  try {
    const page = await browser.newPage();

    for (const target of TARGETS) {
      const inset = Math.round(target.size * target.safe);
      // Beim maskable-Icon füllt die Markenfarbe die Fläche, das Motiv sitzt
      // kleiner in der Mitte — sonst beschneidet Android die Spitze.
      const html = `<!doctype html><meta charset="utf-8">
        <style>
          html,body{margin:0;width:${target.size}px;height:${target.size}px}
          body{background:${inset > 0 ? "#0a84ff" : "transparent"};
               display:grid;place-items:center}
          svg{width:${target.size - inset * 2}px;height:${target.size - inset * 2}px;
              ${inset > 0 ? "border-radius:0" : ""}}
        </style>${source}`;

      await page.setViewport({ width: target.size, height: target.size });
      await page.setContent(html, { waitUntil: "load" });

      const png = await page.screenshot({
        type: "png",
        omitBackground: inset === 0,
      });
      writeFileSync(`public/${target.file}`, png);
      console.log(`public/${target.file}  ${target.size}×${target.size}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
