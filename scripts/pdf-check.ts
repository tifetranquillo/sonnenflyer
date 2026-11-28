/**
 * Rendert eine Seite eines erzeugten PDFs als PNG. Dient der Selbstkontrolle:
 * so lässt sich der Druck ansehen, statt über das Layout zu spekulieren.
 *
 *   curl -o bericht.pdf http://localhost:3100/api/walks/7/pdf
 *   npx tsx scripts/pdf-check.ts bericht.pdf        erste Seite
 *   npx tsx scripts/pdf-check.ts bericht.pdf 2      zweite Seite
 */
import { readFileSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer";

const file = process.argv[2] ?? "bericht.pdf";
const pageNumber = Number(process.argv[3] ?? 1);

const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/build/pdf.min.mjs";
const WORKER = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.6.82/build/pdf.worker.min.mjs";

async function main() {
  const data = readFileSync(file).toString("base64");
  const browser = await puppeteer.launch({ headless: true });

  try {
    const tab = await browser.newPage();
    await tab.goto("about:blank");

    const result = await tab.evaluate(
      async (base64: string, page: number, lib: string, worker: string) => {
        // Nicht-literaler Spezifizierer: TypeScript soll die URL nicht auflösen.
        // pdfjs-dist liegt nicht im Projekt, daher auch keine Typen.
        const pdfjs = (await import(lib)) as {
          GlobalWorkerOptions: { workerSrc: string };
          getDocument: (o: { data: Uint8Array }) => {
            promise: Promise<{
              numPages: number;
              getPage: (n: number) => Promise<{
                getViewport: (o: { scale: number }) => { width: number; height: number };
                render: (o: object) => { promise: Promise<void> };
              }>;
            }>;
          };
        };
        pdfjs.GlobalWorkerOptions.workerSrc = worker;

        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const doc = await pdfjs.getDocument({ data: bytes }).promise;
        const target = await doc.getPage(page);
        const viewport = target.getViewport({ scale: 1.4 });

        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await target.render({
          canvasContext: canvas.getContext("2d")!,
          viewport,
          canvas,
        }).promise;

        return { png: canvas.toDataURL("image/png"), pages: doc.numPages };
      },
      data,
      pageNumber,
      PDFJS,
      WORKER,
    );

    const out = `pdf-seite-${pageNumber}.png`;
    writeFileSync(out, Buffer.from(result.png.split(",")[1], "base64"));
    console.log(`${file}: ${result.pages} Seiten → ${out}`);
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
