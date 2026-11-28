"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { Button } from "@/components/ui/Button";
import { Row } from "@/components/ui/Card";
import { Sheet } from "@/components/ui/Sheet";
import { formatDistance } from "@/components/map/SegmentSheet";
import { STATUS_COLORS, STATUS_LABELS } from "@/lib/config";
import { SPRING, haptic } from "@/lib/motion";
import { formatDuration } from "@/lib/time";
import type { WalkData } from "./types";

const WEATHER = ["sonnig", "bewölkt", "Regen", "kalt"];

type SegmentChoice = "done" | "partial" | "open";

/**
 * Abschluss des Laufs: Kennzahlen bestätigen und die GPS-Erkennung
 * korrigieren. Die Erkennung ist bis hier ein Vorschlag — erst mit dem
 * Speichern wird sie zum Status der Abschnitte.
 */
export function FinishSheet({
  open,
  walk,
  syncing,
  elapsedS,
  counted,
  onClose,
  onFinished,
}: {
  open: boolean;
  walk: WalkData;
  /** Die letzten Punkte sind noch unterwegs, die Liste kann wachsen. */
  syncing: boolean;
  elapsedS: number;
  counted: number;
  onClose: () => void;
  onFinished: () => void;
}) {
  const [flyers, setFlyers] = useState(counted);
  const [weather, setWeather] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [choices, setChoices] = useState<Record<number, SegmentChoice>>({});
  const [saving, setSaving] = useState(false);

  const detected = useMemo(
    () => walk.segments.filter((s) => s.coveredPct > 0),
    [walk.segments],
  );

  useEffect(() => {
    if (!open) return;
    setFlyers(counted);
    // Nur Vorschläge für noch unbekannte Abschnitte setzen: die Liste wächst
    // nach, während die letzten GPS-Punkte eintreffen, und eine schon
    // getroffene Entscheidung darf dabei nicht verloren gehen.
    setChoices((previous) => {
      const next = { ...previous };
      for (const s of detected) {
        if (next[s.id] === undefined) next[s.id] = s.suggested ? "done" : "partial";
      }
      return next;
    });
    // `counted` absichtlich nicht als Abhängigkeit: der Zähler läuft weiter,
    // soll die Eingabe im Formular aber nicht überschreiben.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, detected]);

  const doneCount = Object.values(choices).filter((c) => c === "done").length;
  const houses = detected
    .filter((s) => choices[s.id] === "done")
    .reduce((n, s) => n + s.houseCount, 0);

  const save = async () => {
    haptic([14, 50, 20]);
    setSaving(true);
    const res = await fetch(`/api/walks/${walk.id}/finish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        flyersDistributed: flyers,
        durationS: elapsedS,
        weather,
        note: note.trim() || null,
        segments: detected.map((s) => ({ id: s.id, status: choices[s.id] ?? "open" })),
      }),
    });
    setSaving(false);
    if (res.ok) onFinished();
  };

  return (
    <Sheet open={open} onClose={onClose} detents={[0.62, 0.94]} modal>
      <div className="px-5 pb-28">
        <h2 className="text-title">Lauf beenden</h2>
        <p className="text-footnote vibrant-secondary mt-0.5">
          {walk.district?.name ?? "Freier Lauf"}
        </p>

        <div className="mt-5">
          <h3 className="text-footnote vibrant-secondary mb-1 uppercase">Kennzahlen</h3>
          <Row label="Dauer" value={formatDuration(elapsedS)} />
          <Row label="Strecke" value={formatDistance(walk.distanceM)} />
          <Row
            label="Flyer pro Stunde"
            value={elapsedS > 60 ? Math.round((flyers / elapsedS) * 3600) : "—"}
          />
          <Row label="Erreichte Adressen" value={houses} />
        </div>

        <div className="mt-5">
          <h3 className="text-footnote vibrant-secondary mb-2 uppercase">Flyer verteilt</h3>
          <div className="flex items-center gap-2">
            <input
              type="number"
              inputMode="numeric"
              value={flyers}
              onChange={(e) => setFlyers(Math.max(0, Number(e.target.value) || 0))}
              className="text-title tabular w-28 rounded-[var(--radius-control)] px-3 py-2"
              style={{ background: "var(--fill-quaternary)", color: "var(--label)" }}
            />
            <span className="text-footnote vibrant-secondary">
              gezählt waren {counted}
            </span>
          </div>
        </div>

        <div className="mt-5">
          <h3 className="text-footnote vibrant-secondary mb-2 uppercase">Wetter</h3>
          <div className="flex flex-wrap gap-1.5">
            {WEATHER.map((w) => {
              const active = weather === w;
              return (
                <motion.button
                  key={w}
                  whileTap={{ scale: 0.95 }}
                  transition={SPRING.snappy}
                  onPointerDown={() => {
                    haptic(5);
                    setWeather(active ? null : w);
                  }}
                  className="text-footnote min-h-11 rounded-full px-4 font-medium"
                  style={
                    active
                      ? { background: "var(--color-accent)", color: "#fff" }
                      : { background: "var(--fill-quaternary)", color: "var(--label-secondary)" }
                  }
                >
                  {w}
                </motion.button>
              );
            })}
          </div>
        </div>

        <div className="mt-5">
          <h3 className="text-footnote vibrant-secondary mb-2 uppercase">Notiz</h3>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="Besonderheiten, Hunde, Zugangsprobleme …"
            className="text-body w-full rounded-[var(--radius-control)] px-3 py-2"
            style={{ background: "var(--fill-quaternary)", color: "var(--label)" }}
          />
        </div>

        <div className="mt-6">
          <h3 className="text-footnote vibrant-secondary mb-1 uppercase">
            Erkannte Abschnitte ({doneCount} von {detected.length} erledigt)
          </h3>
          {syncing && (
            <p className="text-footnote vibrant-secondary py-2">
              Die letzten Punkte werden noch übertragen — die Liste kann sich
              gleich noch ergänzen.
            </p>
          )}
          {detected.length === 0 && !syncing && (
            <p className="text-footnote vibrant-secondary py-3">
              Das GPS hat keine Abschnitte erkannt. Du kannst sie auf der Karte von Hand
              abhaken.
            </p>
          )}
          {detected.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between gap-3 py-2"
              style={{ borderBottom: "1px solid var(--separator)" }}
            >
              <div className="min-w-0">
                <div className="text-body truncate">
                  {s.name} <span className="vibrant-secondary">· {s.idx + 1}</span>
                </div>
                <div className="text-caption vibrant-secondary">
                  {s.coveredPct} % abgedeckt · {s.houseCount} Adressen ·{" "}
                  {formatDistance(s.lengthM)}
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                {(["done", "partial", "open"] as SegmentChoice[]).map((choice) => {
                  const active = (choices[s.id] ?? "open") === choice;
                  return (
                    <button
                      key={choice}
                      onPointerDown={() => {
                        haptic(5);
                        setChoices((c) => ({ ...c, [s.id]: choice }));
                      }}
                      className="text-caption min-h-11 rounded-[9px] px-2.5 font-semibold"
                      style={
                        active
                          ? { background: STATUS_COLORS[choice], color: "#fff" }
                          : {
                              background: "var(--fill-quaternary)",
                              color: "var(--label-secondary)",
                            }
                      }
                    >
                      {STATUS_LABELS[choice]}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div
        className="material absolute inset-x-0 bottom-0 flex gap-2 px-5 pt-3"
        style={{
          paddingBottom: "calc(1rem + var(--spacing-safe-bottom))",
          boxShadow: "0 -0.5px 0 var(--separator)",
        }}
      >
        <Button variant="plain" size="lg" onClick={onClose}>
          Weiterlaufen
        </Button>
        <Button
          variant="filled"
          size="lg"
          feedback
          disabled={saving}
          className="flex-1"
          onClick={() => void save()}
        >
          Speichern
        </Button>
      </div>
    </Sheet>
  );
}
