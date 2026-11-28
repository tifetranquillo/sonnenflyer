"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { formatDistance } from "@/components/map/SegmentSheet";
import { formatMinutes } from "@/components/districts/DistrictCard";
import { MiniMap, type SkeletonLine } from "@/components/districts/MiniMap";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import { SPRING, haptic } from "@/lib/motion";
import type { WalkData } from "./types";

type Suggestion = {
  id: number;
  name: string;
  houseCount: number;
  estMinutes: number;
  distanceFromCenterM: number;
  score: number;
  coveragePct: number;
  skeleton: SkeletonLine[];
};

/**
 * Startpunkt des Lauf-Modus: entweder ein vorgeschlagenes Revier oder ein
 * freier Lauf, bei dem die Erkennung gegen alles entlang des Wegs prüft.
 */
export function WalkStart({ onStarted }: { onStarted: (walk: WalkData) => void }) {
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [starting, setStarting] = useState<number | "free" | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/districts?limit=4")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => active && setSuggestions(d?.districts ?? []));
    return () => {
      active = false;
    };
  }, []);

  const start = async (districtId?: number) => {
    haptic([12, 40, 16]);
    setStarting(districtId ?? "free");
    const res = await fetch("/api/walks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(districtId !== undefined ? { districtId } : {}),
    });
    setStarting(null);
    if (res.ok) onStarted((await res.json()) as WalkData);
  };

  return (
    <Screen title="Lauf" subtitle="Revier wählen oder frei loslaufen">
      <div className="flex flex-col gap-2.5 pt-1">
        {(suggestions ?? []).map((d, i) => (
          <motion.div
            key={d.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING.default, delay: i * 0.04 }}
          >
            <Card className="flex items-center gap-3.5 p-3.5">
              <div
                className="shrink-0 overflow-hidden rounded-[10px]"
                style={{ background: "var(--fill-quaternary)" }}
              >
                <MiniMap skeleton={d.skeleton} width={64} height={64} />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-headline truncate">{d.name}</h3>
                <p className="text-footnote vibrant-secondary mt-0.5 truncate">
                  {d.houseCount} Adressen · {formatMinutes(d.estMinutes)}
                </p>
                <p
                  className="text-caption mt-0.5 truncate"
                  style={{ color: "var(--label-tertiary)" }}
                >
                  {formatDistance(d.distanceFromCenterM)} bis zum Start
                </p>
              </div>
              <Button
                variant="tinted"
                feedback
                disabled={starting !== null}
                onClick={() => void start(d.id)}
                className="shrink-0"
              >
                {starting === d.id ? "…" : "Start"}
              </Button>
            </Card>
          </motion.div>
        ))}

        {suggestions === null &&
          [0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-[94px] animate-pulse rounded-[var(--radius-card)]"
              style={{ background: "var(--fill-quaternary)" }}
            />
          ))}

        <Button
          variant="plain"
          size="lg"
          disabled={starting !== null}
          onClick={() => void start()}
          className="mt-2"
        >
          Freier Lauf ohne Revier
        </Button>

        <p className="text-caption vibrant-secondary px-6 pb-4 text-center">
          Der Lauf zeichnet deinen Weg per GPS auf und erkennt abgegangene
          Abschnitte automatisch. Am Ende kannst du jede Erkennung korrigieren.
        </p>
      </div>
    </Screen>
  );
}
