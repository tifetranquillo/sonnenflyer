"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ActiveWalk } from "@/components/walk/ActiveWalk";
import { WalkStart } from "@/components/walk/WalkStart";
import type { WalkData } from "@/components/walk/types";
import { Screen } from "@/components/ui/Screen";

export default function WalkPage() {
  const router = useRouter();
  /** `undefined` = wird geladen, `null` = kein Lauf aktiv. */
  const [walk, setWalk] = useState<WalkData | null | undefined>(undefined);

  const load = useCallback(async () => {
    const res = await fetch("/api/walks/active");
    if (!res.ok) return null;
    return (await res.json()) as WalkData | null;
  }, []);

  useEffect(() => {
    let active = true;
    void load().then((d) => active && setWalk(d));
    return () => {
      active = false;
    };
  }, [load]);

  if (walk === undefined) {
    return (
      <Screen title="Lauf">
        <div
          className="mt-2 h-24 animate-pulse rounded-[var(--radius-card)]"
          style={{ background: "var(--fill-quaternary)" }}
        />
      </Screen>
    );
  }

  if (walk === null || walk.status !== "active") {
    return <WalkStart onStarted={setWalk} />;
  }

  return (
    <ActiveWalk
      key={walk.id}
      walk={walk}
      onReload={load}
      onFinished={() => {
        const finished = walk.id;
        setWalk(null);
        // Direkt in den fertigen Bericht: das ist das Ergebnis des Laufs,
        // und von dort geht das PDF für den Arbeitgeber raus.
        router.push(`/berichte/${finished}`);
      }}
    />
  );
}
