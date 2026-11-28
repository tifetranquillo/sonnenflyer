/**
 * Lese-Endpunkte dürfen in der gehosteten Demo an der Edge liegen. Self-hosted
 * bleibt `no-store`, damit Statusänderungen sofort sichtbar sind.
 */
export const READ_CACHE =
  process.env.DEMO_MODE === "1"
    ? "public, s-maxage=60, stale-while-revalidate=86400"
    : "no-store";