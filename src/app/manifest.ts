import type { MetadataRoute } from "next";

/**
 * Macht die App vom Home-Screen startbar. `standalone` nimmt die
 * Browser-Leisten weg — die App ist ein Shell-Layout mit eigener Tab-Bar,
 * und beim Verteilen zählt jeder Pixel Kartenfläche.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SonnenFlyer",
    short_name: "SonnenFlyer",
    description: "Solar-Flyer planen, tracken und dokumentieren",
    lang: "de",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f2f2f7",
    theme_color: "#f2f2f7",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: "Lauf starten", url: "/lauf" },
      { name: "Reviere", url: "/reviere" },
    ],
  };
}
