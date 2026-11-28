import "server-only";
import type { Browser } from "puppeteer";

/**
 * PDF aus der Druckvorlage `/druck/[id]`. Der Weg über einen Headless-Browser
 * statt über eine PDF-Bibliothek hat einen Grund: so steckt das Kartenbild mit
 * im Bericht, und das Layout ist dasselbe HTML, das man am Bildschirm prüfen
 * kann. Puppeteer liegt für `scripts/shot.ts` ohnehin im Projekt.
 */
export async function renderWalkPdf(
  url: string,
  /** Steht links in der Fußzeile jeder Seite. */
  note: string,
): Promise<Uint8Array> {
  const browser = await sharedBrowser();

  try {
    const page = await browser.newPage();
    // 1,5-fach auf 1000 px ergibt rund 200 dpi auf A4 — druckscharf, und das
    // PDF bleibt bei etwa 1,5 MB statt 2,5.
    await page.setViewport({ width: 1000, height: 1500, deviceScaleFactor: 1.5 });
    // Das Blatt ist hell, egal wie das Telefon eingestellt ist.
    await page.emulateMediaFeatures([
      { name: "prefers-color-scheme", value: "light" },
    ]);

    const response = await page.goto(url, {
      waitUntil: "networkidle2",
      timeout: 90_000,
    });
    if (!response || !response.ok()) {
      throw new Error(`Druckvorlage antwortete mit ${response?.status() ?? "nichts"}`);
    }

    // Die Karte meldet selbst, wenn sie fertig gezeichnet und als Bild
    // eingesetzt ist. Ohne dieses Warten druckt der Browser ein leeres Feld.
    await page
      .waitForFunction(
        () => (window as unknown as { __sfPrintReady?: boolean }).__sfPrintReady === true,
        { timeout: 45_000 },
      )
      .catch(() => undefined);

    await page.emulateMediaType("print");

    const pdf = await page.pdf({
      format: "a4",
      printBackground: true,
      margin: { top: "13mm", bottom: "16mm", left: "13mm", right: "13mm" },
      // Die Fußzeile gehört in den Seitenrand. Als letztes Element im Fluss
      // schob sie bei langen Berichten eine fast leere zweite Seite nach.
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate: `
        <div style="width:100%;margin:0 13mm;font:7.5pt -apple-system,'Segoe UI',sans-serif;
                    color:#6b6b70;display:flex;justify-content:space-between;
                    border-top:0.5px solid #d1d1d6;padding-top:2mm">
          <span>${escapeHtml(note)}</span>
          <span>Seite <span class="pageNumber"></span> von <span class="totalPages"></span></span>
        </div>`,
    });

    await page.close();
    return pdf;
  } finally {
    scheduleShutdown();
  }
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );
}

/** Browser-Instanz und ihr Abschalt-Timer leben über Aufrufe hinaus. */
const cache = globalThis as unknown as {
  sfPdfBrowser?: Promise<Browser>;
  sfPdfTimer?: NodeJS.Timeout;
};

/** Nach dieser Ruhezeit wird der Browser beendet. */
const IDLE_MS = 5 * 60_000;

/**
 * Ein Browser für mehrere Berichte. Chrome zu starten kostet rund drei
 * Sekunden — bei jedem Export aufs Neue wäre das ein Viertel der Wartezeit.
 */
async function sharedBrowser(): Promise<Browser> {
  clearTimeout(cache.sfPdfTimer);

  const existing = await cache.sfPdfBrowser?.catch(() => undefined);
  if (existing?.connected) return existing;

  const { default: puppeteer } = await import("puppeteer");
  cache.sfPdfBrowser = puppeteer.launch({
    headless: true,
    // Dieselben Flags wie scripts/shot.ts: ohne GPU zeichnet MapLibre sonst
    // nichts, und das Kartenbild bliebe leer.
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });

  return cache.sfPdfBrowser;
}

function scheduleShutdown() {
  clearTimeout(cache.sfPdfTimer);
  cache.sfPdfTimer = setTimeout(() => {
    const pending = cache.sfPdfBrowser;
    cache.sfPdfBrowser = undefined;
    void pending?.then((b) => b.close()).catch(() => undefined);
  }, IDLE_MS);
  // Ein wartender Timer darf den Prozess nicht am Beenden hindern.
  cache.sfPdfTimer.unref?.();
}

/**
 * Die eigene Adresse aus Sicht des Servers. Der Headless-Browser geht direkt
 * auf localhost — über Tailscale käme er an der TLS-Schicht nicht vorbei.
 */
export function selfOrigin(request: Request): string {
  if (process.env.FLYER_SELF_URL) return process.env.FLYER_SELF_URL;

  const { hostname, port } = new URL(request.url);
  const local = hostname === "localhost" || hostname === "127.0.0.1";
  return `http://127.0.0.1:${(local && port) || process.env.PORT || 3100}`;
}
