export { AREA, AREAS, AREA_ID } from "./areas";

export const RING_LABELS = ["0–1 km", "1–3 km", "3–7 km", "7–15 km", "über 15 km"];

export const STATUS_LABELS: Record<string, string> = {
  open: "Offen",
  partial: "Teilweise",
  done: "Erledigt",
  blocked: "Gesperrt",
};

export const STATUS_COLORS: Record<string, string> = {
  open: "#8e8e93",
  partial: "#ff9f0a",
  done: "#30d158",
  blocked: "#ff453a",
};

/**
 * Auf der Karte braucht "Offen" mehr Kontrast als in der Oberfläche: dort
 * steht die Linie in einer hellen Hülle, nicht auf neutralem Hintergrund.
 */
export const openLineColor = (dark: boolean) => (dark ? "#aeaeb2" : "#48484a");
