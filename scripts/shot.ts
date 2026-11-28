/**
 * Screenshot plus Browser-Konsole eines Screens. Dient der Selbstkontrolle:
 * Layout und Laufzeitfehler lassen sich so prüfen, ohne am Handy zu raten.
 *
 *   npx tsx scripts/shot.ts /              mobil, hell
 *   npx tsx scripts/shot.ts /reviere dark desktop
 */
import type maplibregl from "maplibre-gl";
import puppeteer, { type Browser } from "puppeteer";

const path = process.argv[2] ?? "/";
const scheme = process.argv.includes("dark") ? "dark" : "light";
const desktop = process.argv.includes("desktop");

/** `port=3101` erlaubt es, gegen eine Test-Instanz zu schauen. */
const port = process.argv.find((a) => a.startsWith("port="))?.slice(5) ?? "3100";
const BASE = `http://localhost:${port}`;

async function main() {
const browser = await puppeteer.launch({
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});

try {
  await run(browser);
} finally {
  // Ohne das bleiben nach jedem Fehlschlag Chrome-Prozesse liegen, und der
  // nächste Lauf scheitert an einem belegten Profil.
  await browser.close();
}
}

async function run(browser: Browser) {
const page = await browser.newPage();
await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
await page.setViewport(
  desktop
    ? { width: 1280, height: 860, deviceScaleFactor: 1 }
    : { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
);

// Standort vortäuschen, damit sich der Lauf-Modus prüfen lässt:
//   npx tsx scripts/shot.ts /lauf gps=13.405,52.52
const gps = process.argv.find((a) => a.startsWith("gps="))?.slice(4);
if (gps) {
  const [longitude, latitude] = gps.split(",").map(Number);
  await browser
    .defaultBrowserContext()
    .overridePermissions(BASE, ["geolocation"]);
  await page.setGeolocation({ longitude, latitude, accuracy: 9 });
}

const messages: string[] = [];
page.on("console", (m) => messages.push(`[${m.type()}] ${m.text()}`));
page.on("pageerror", (e) => messages.push(`[pageerror] ${(e as Error).message}`));
page.on("requestfailed", (r) =>
  messages.push(`[requestfailed] ${r.failure()?.errorText} ${r.url().slice(0, 120)}`),
);
page.on("response", (r) => {
  if (r.status() >= 400) messages.push(`[http ${r.status()}] ${r.url().slice(0, 120)}`);
  if (r.url().includes("/api/")) {
    messages.push(`[api ${r.status()}] ${r.url().replace(BASE, "")}`);
  }
});

await page.goto(BASE + path, { waitUntil: "networkidle2", timeout: 90_000 });
await new Promise((r) => setTimeout(r, 6000));

// Optional einen Schalter betätigen, z. B. "Satellit" oder "Potenzial".
const click = process.argv.find((a) => a.startsWith("klick="))?.slice(6);
if (click) {
  const handle = await page
    .locator(`::-p-text(${click})`)
    .setTimeout(15_000)
    .waitHandle();
  // Über die Mitte des Elements klicken: handle.click() scheitert an
  // Elementen, die in einer pointer-events-none-Schicht liegen.
  const box = await handle.boundingBox();
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await new Promise((r) => setTimeout(r, 2500));
}

// Der Karte Zeit geben, Kacheln zu holen und zu zeichnen.
await new Promise((r) => setTimeout(r, 9000));

// Optional auf eine Bildschirmposition tippen, etwa um eine Straße zu wählen.
const tap = process.argv.find((a) => a.startsWith("tipp="))?.slice(5);
if (tap) {
  const point =
    tap === "auto"
      ? await page.evaluate(() => {
          // Einen gezeichneten Abschnitt suchen und dessen Mitte auf
          // Bildschirmkoordinaten projizieren.
          const m = (window as unknown as { __sfMap?: maplibregl.Map }).__sfMap;
          if (!m) return null;
          const w = window.innerWidth;
          const h = window.innerHeight;

          for (const hit of m.queryRenderedFeatures({ layers: ["segments-line"] })) {
            if (hit.geometry.type !== "LineString") continue;
            const coords = hit.geometry.coordinates;
            const mid = coords[Math.floor(coords.length / 2)] as [number, number];
            const p = m.project(mid);
            // Mitte des Bildschirms, damit nicht die schwebenden Leisten
            // den Treffer abfangen.
            if (p.x < 60 || p.x > w - 60 || p.y < h * 0.3 || p.y > h * 0.6) continue;
            return { x: Math.round(p.x), y: Math.round(p.y), name: hit.properties?.name };
          }
          return null;
        })
      : (() => {
          const [x, y] = tap.split(",").map(Number);
          return { x, y, name: null };
        })();

  if (point) {
    console.log(`Tippe auf ${point.x},${point.y}${point.name ? ` (${point.name})` : ""}`);
    await page.mouse.click(point.x, point.y);
    await new Promise((r) => setTimeout(r, 2500));
  } else {
    console.log("Kein Abschnitt zum Antippen gefunden");
  }
}

// Auf ein fertig gezeichnetes Bild warten. Der Software-Renderer braucht für
// einen Frame lange; läuft gerade eine Kamera-Animation, erwischt der
// Screenshot sonst ein halb gezeichnetes Bild — Kacheln da, Linien noch nicht.
await page.evaluate(
  () =>
    new Promise<void>((resolve) => {
      const m = (window as unknown as { __sfMap?: maplibregl.Map }).__sfMap;
      if (!m) return resolve();
      m.stop();
      m.once("idle", () => resolve());
      m.triggerRepaint();
      setTimeout(resolve, 8000);
    }),
);
await new Promise((r) => setTimeout(r, 1500));

const suffix = (click ? `-${click.toLowerCase()}` : "") + (tap ? "-tipp" : "");
const file = `shot${path.replace(/\//g, "-") || "-home"}-${scheme}${suffix}${desktop ? "-desktop" : ""}.png`;
await page.screenshot({ path: file as `${string}.png` });

const mapState = await page.evaluate(() => {
  const m = (window as unknown as { __sfMap?: maplibregl.Map }).__sfMap;
  if (!m) return "keine Karte gefunden";
  const source = m.getSource("segments") as unknown as { _data?: GeoJSON.FeatureCollection };
  return {
    zoom: Number(m.getZoom().toFixed(2)),
    styleLoaded: m.isStyleLoaded(),
    ownLayers: m
      .getStyle()
      .layers.filter((l) => /^(segments|track|route)/.test(l.id))
      .map((l) => l.id),
    geladeneAbschnitte:
      (window as unknown as { __sfSegments?: number }).__sfSegments ?? "nie geladen",
    layerCount: m.getStyle().layers.length,
    sourceFeatures: source?._data?.features?.length ?? "keine Source",
    renderedSegments: m.queryRenderedFeatures({ layers: ["segments-line"] }).length,
    paint: ["segments-line", "segments-casing", "route-line"].map((id) =>
      m.getLayer(id)
        ? {
            id,
            visible: m.getLayoutProperty(id, "visibility") ?? "visible",
            opacity: m.getPaintProperty(id, "line-opacity"),
          }
        : { id, visible: "LAYER FEHLT" },
    ),
    /** Wo in der Reihenfolge liegen unsere Layer? */
    order: m.getStyle().layers.map((l) => l.id).slice(-8),
  };
});

const diagnostics = await page.evaluate(() => {
  const canvas = document.querySelector("canvas");
  const gl = canvas?.getContext("webgl2") ?? canvas?.getContext("webgl");
  return {
    canvas: canvas
      ? { w: canvas.width, h: canvas.height, cssW: canvas.clientWidth, cssH: canvas.clientHeight }
      : null,
    webgl: Boolean(gl),
    canvasCount: document.querySelectorAll("canvas").length,
    mapContainer: document.querySelector(".maplibregl-map") ? "vorhanden" : "fehlt",
    layers: document.querySelectorAll(".maplibregl-canvas-container").length,
  };
});

console.log(`Screenshot: ${file}`);
console.log("Karte:", JSON.stringify(mapState, null, 2));
console.log("Diagnose:", JSON.stringify(diagnostics, null, 2));
console.log(`\nKonsole (${messages.length}):`);
for (const m of messages.slice(0, 40)) console.log("  " + m);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
