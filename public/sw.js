/*
  Service Worker für SonnenFlyer.

  Zweck ist nicht Geschwindigkeit, sondern Durchhalten: in einem Wohngebiet
  bricht das Mobilnetz ab, und dann muss die App weiterlaufen — Karte aus dem
  Kachel-Cache, letzte Daten aus dem Antwort-Cache, GPS-Punkte in der Queue
  im localStorage (siehe src/lib/walk/useTracker.ts).

  Version hochzählen, sobald sich die Strategie ändert: der alte Cache wird
  beim Aktivieren verworfen.
*/
const VERSION = "sonnenflyer-v1";
const SHELL = `${VERSION}-shell`;
const DATA = `${VERSION}-data`;
const TILES = `${VERSION}-tiles`;

/** Die vier Screens plus Ausweichseite — reicht für einen Kaltstart offline. */
const SHELL_URLS = ["/", "/reviere", "/lauf", "/berichte", "/offline"];

/** Mehr Kacheln braucht niemand für 15 km Umkreis; ältere fliegen raus. */
const TILE_LIMIT = 1200;

/** Diese Endpunkte sind nur live sinnvoll und werden nie beantwortet aus dem Cache. */
const LIVE_ONLY = [/\/api\/walks\/active$/, /\/api\/walks\/\d+\/points$/];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(SHELL_URLS))
      // Ein fehlender Screen darf die Installation nicht scheitern lassen.
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // Schreibende Aufrufe gehen immer ins Netz. Scheitern sie, wiederholt die
  // Queue sie später — ein Cache wäre hier schädlich.
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith("/api/")) {
      if (LIVE_ONLY.some((re) => re.test(url.pathname))) return;
      event.respondWith(networkFirst(request, DATA));
      return;
    }

    // Gehashte Build-Dateien ändern sich nie unter derselben Adresse.
    if (url.pathname.startsWith("/_next/static/")) {
      event.respondWith(cacheFirst(request, SHELL, 0));
      return;
    }

    if (request.mode === "navigate") {
      event.respondWith(pageOrOffline(request));
      return;
    }

    return;
  }

  // Kartenkacheln und -stile von MapTiler und den freien Fallback-Quellen.
  if (/(maptiler|openstreetmap|arcgisonline|stadiamaps)\./.test(url.hostname)) {
    event.respondWith(cacheFirst(request, TILES, TILE_LIMIT));
  }
});

async function cacheFirst(request, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;

  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    if (limit > 0) void trim(cache, limit);
  }
  return response;
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw error;
  }
}

async function pageOrOffline(request) {
  const cache = await caches.open(SHELL);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch {
    return (
      (await cache.match(request)) ??
      (await cache.match("/offline")) ??
      new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } })
    );
  }
}

/** Älteste Einträge zuerst verwerfen — Caches halten die Einfügereihenfolge. */
async function trim(cache, limit) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - limit))) {
    await cache.delete(key);
  }
}
