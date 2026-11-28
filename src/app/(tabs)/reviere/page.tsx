"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { DistrictCard, type DistrictListItem } from "@/components/districts/DistrictCard";
import { DistrictSheet } from "@/components/districts/DistrictSheet";
import { Screen } from "@/components/ui/Screen";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { RingSummary } from "@/lib/districts/suggest";
import { SPRING } from "@/lib/motion";

type Response = {
  rings: RingSummary[];
  activeRing: number;
  total: number;
  districts: DistrictListItem[];
};

export default function DistrictsPage() {
  const [data, setData] = useState<Response | null>(null);
  const [ring, setRing] = useState<string>("alle");
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/districts?limit=40")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Response | null) => active && setData(d));
    return () => {
      active = false;
    };
  }, []);

  const options = useMemo(
    () => [
      { value: "alle", label: "Alle" },
      ...(data?.rings ?? []).map((r) => ({ value: String(r.ring), label: r.label })),
    ],
    [data],
  );

  const visible = useMemo(() => {
    const all = data?.districts ?? [];
    return ring === "alle" ? all : all.filter((d) => d.ring === Number(ring));
  }, [data, ring]);

  return (
    <>
      <Screen
        title="Reviere"
        subtitle={
          data
            ? `Potenzial zuerst — ${data.total} Reviere im Gebiet`
            : "Vorschläge nach Potenzial"
        }
      >
        {options.length > 1 && (
          <div className="-mx-4 overflow-x-auto px-4 pb-1">
            <SegmentedControl
              layoutId="ring"
              options={options}
              value={ring}
              onChange={setRing}
            />
          </div>
        )}

        {!data ? (
          <div className="mt-3 flex flex-col gap-2.5">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-[122px] animate-pulse rounded-[var(--radius-card)]"
                style={{ background: "var(--fill-quaternary)" }}
              />
            ))}
          </div>
        ) : (
          <motion.div layout className="mt-3 flex flex-col gap-2.5">
            {visible.map((district, i) => (
              <DistrictCard
                key={district.id}
                district={district}
                rank={ring === "alle" ? i : -1}
                onOpen={() => setSelected(district.id)}
              />
            ))}

            {visible.length === 0 && (
              <p className="text-body vibrant-secondary py-10 text-center">
                In diesem Ring gibt es keine Reviere.
              </p>
            )}

            <motion.p
              layout
              transition={SPRING.default}
              className="text-caption vibrant-secondary px-2 pt-1 pb-2 text-center"
            >
              {visible.length} von {data.total} Revieren · Potenzial zuerst, Entfernung als Tiebreaker
            </motion.p>
          </motion.div>
        )}
      </Screen>

      <DistrictSheet
        districtId={selected}
        skeleton={visible.find((d) => d.id === selected)?.skeleton ?? []}
        onClose={() => setSelected(null)}
      />
    </>
  );
}
