import type { LngLat } from "@/lib/geo";

export type WalkSegmentRow = {
  id: number;
  name: string;
  idx: number;
  status: string;
  houseCount: number;
  lengthM: number;
  coveredPct: number;
  source: string | null;
  suggested: boolean;
};

export type WalkData = {
  id: number;
  status: "active" | "finished" | "discarded";
  startedAt: string;
  endedAt: string | null;
  pausedS: number;
  durationS: number;
  distanceM: number;
  flyersCounted: number;
  flyersDistributed: number;
  note: string | null;
  weather: string | null;
  track: LngLat[];
  plannedRoute: number[];
  district: {
    id: number;
    name: string;
    houseCount: number;
    estMinutes: number;
    coveragePct: number;
  } | null;
  route: { coordinates: LngLat[]; totalM: number } | null;
  segments: WalkSegmentRow[];
};
