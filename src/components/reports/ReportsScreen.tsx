"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { EmptyState, Screen } from "@/components/ui/Screen";
import type { Summary } from "@/lib/reports/summary";
import { Dashboard } from "./Dashboard";
import { WalkCard, type WalkHistoryItem } from "./WalkCard";

export function ReportsScreen() {
  const router = useRouter();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [walks, setWalks] = useState<WalkHistoryItem[] | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [s, w] = await Promise.all([
        fetch("/api/reports").then((r) => r.json() as Promise<Summary>),
        fetch("/api/walks").then(
          (r) => r.json() as Promise<{ walks: WalkHistoryItem[] }>,
        ),
      ]);
      if (!alive) return;
      setSummary(s);
      setWalks(w.walks);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const subtitle =
    walks === null
      ? "lädt …"
      : walks.length === 0
        ? "Laufberichte für SonnenFlyer"
        : `${walks.length} ${walks.length === 1 ? "Lauf" : "Läufe"} dokumentiert`;

  return (
    <Screen title="Berichte" subtitle={subtitle}>
      {walks === null || summary === null ? (
        <LoadingSkeleton />
      ) : walks.length === 0 ? (
        <EmptyState
          title="Noch keine Läufe"
          description="Nach dem ersten abgeschlossenen Lauf findest du hier Route, Dauer, Flyer-Anzahl und den PDF-Export für den Arbeitgeber."
        />
      ) : (
        <div className="space-y-3">
          <Dashboard summary={summary} />

          <h2 className="text-footnote vibrant-secondary px-1 pt-2 uppercase">
            Läufe
          </h2>
          {walks.map((item) => (
            <WalkCard
              key={item.id}
              item={item}
              onOpen={() => router.push(`/berichte/${item.id}`)}
            />
          ))}
        </div>
      )}
    </Screen>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-3 pt-1">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="rounded-[var(--radius-card)]"
          style={{
            height: i === 0 ? 168 : 112,
            background: "var(--fill-quaternary)",
          }}
        />
      ))}
    </div>
  );
}
