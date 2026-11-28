import { STATUS_COLORS } from "@/lib/config";
import type { LngLat } from "@/lib/geo";

export type SkeletonLine = { line: [LngLat, LngLat]; status: string };

/**
 * Straßen-Gerippe eines Reviers als SVG. Jeder Abschnitt ist auf seine
 * Luftlinie reduziert — das genügt, um die Form des Gebiets und den
 * Fortschritt auf einen Blick zu erkennen, und kostet keine Kachel-Abfrage.
 */
export function MiniMap({
  skeleton,
  width = 92,
  height = 92,
  className = "",
}: {
  skeleton: SkeletonLine[];
  width?: number;
  height?: number;
  className?: string;
}) {
  const points = skeleton.flatMap((s) => s.line);
  if (points.length === 0) {
    return <div className={className} style={{ width, height }} aria-hidden />;
  }

  const refLat = points[0][1];
  // Längengrade sind auf dieser Breite kürzer — ohne Korrektur wird das Bild
  // in Ost-West-Richtung gestreckt.
  const kx = Math.cos((refLat * Math.PI) / 180);
  const projected = skeleton.map((s) => ({
    status: s.status,
    a: [s.line[0][0] * kx, -s.line[0][1]] as [number, number],
    b: [s.line[1][0] * kx, -s.line[1][1]] as [number, number],
  }));

  const xs = projected.flatMap((s) => [s.a[0], s.b[0]]);
  const ys = projected.flatMap((s) => [s.a[1], s.b[1]]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const pad = 6;
  const spanX = Math.max(maxX - minX, 1e-9);
  const spanY = Math.max(maxY - minY, 1e-9);
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;

  const place = ([x, y]: [number, number]) => [
    offsetX + (x - minX) * scale,
    offsetY + (y - minY) * scale,
  ];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      aria-hidden
    >
      {projected.map((s, i) => {
        const [x1, y1] = place(s.a);
        const [x2, y2] = place(s.b);
        const done = s.status === "done" || s.status === "blocked";
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={done ? STATUS_COLORS[s.status] : "var(--label-tertiary)"}
            strokeWidth={done ? 2.4 : 1.8}
            strokeLinecap="round"
            opacity={done ? 0.95 : 0.8}
          />
        );
      })}
    </svg>
  );
}
