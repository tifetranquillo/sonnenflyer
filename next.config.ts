import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // puppeteer erzeugt die PDF-Berichte und darf nicht mitgebündelt werden.
  serverExternalPackages: ["better-sqlite3", "puppeteer"],
  // Das Dev-Abzeichen sitzt unten links auf der Tab-Bar.
  devIndicators: false,
  /**
   * Eine zweite Instanz (etwa gegen `data/test.db`) braucht ein eigenes
   * Build-Verzeichnis — sonst streiten sich beide um den Webpack-Cache und
   * liefern sporadisch 404.
   */
  distDir: process.env.FLYER_DIST_DIR ?? ".next",
  /**
   * Die Demo-Datenbank liegt als Snapshot im Deployment und wird zur Laufzeit
   * nach `/tmp` kopiert. Ohne diesen Include findet der Serverless-Bundler
   * die Datei nicht.
   */
  ...(process.env.DEMO_MODE === "1"
    ? {
        outputFileTracingIncludes: {
          // Nur die Routen, die wirklich Daten lesen/schreiben — die
          // statischen Screens brauchen den Snapshot nicht im Bundle.
          "/api/**/*": ["./demo/sonnenflyer-demo.db"],
          "/berichte/**/*": ["./demo/sonnenflyer-demo.db"],
          "/druck/**/*": ["./demo/sonnenflyer-demo.db"],
        },
      }
    : {}),
  /**
   * Der PDF-Druck und die Diagnose-Skripte rufen die App über 127.0.0.1 auf,
   * das Handy über den Tailnet-Namen. Beides ist gewollt.
   */
  allowedDevOrigins: ["127.0.0.1", "localhost", "*.ts.net"],
};

export default nextConfig;
