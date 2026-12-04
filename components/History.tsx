"use client";

import { useEffect, useMemo, useState } from "react";
import type { Lift } from "@/lib/analysis/types";
import { api, errorMessage } from "@/lib/client";
import { LIFT_LABEL, formatDate } from "@/lib/labels";
import type { SetSummary } from "@/lib/sets";
import { TrendChart } from "./Charts";
import SetRow from "./SetRow";

const FILTERS: (Lift | "all")[] = ["all", "squat", "bench", "deadlift"];

export default function History({ onOpen }: { onOpen: (id: string) => void }) {
  const [sets, setSets] = useState<SetSummary[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Lift | "all">("all");

  useEffect(() => {
    api<{ sets: SetSummary[] }>("/api/sets")
      .then((r) => setSets(r.sets))
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const shown = useMemo(() => (sets ?? []).filter((s) => filter === "all" || s.lift === filter), [sets, filter]);

  // Group by day
  const days = useMemo(() => {
    const out: { day: string; items: SetSummary[] }[] = [];
    for (const s of shown) {
      const day = formatDate(s.createdAt);
      const last = out[out.length - 1];
      if (last && last.day === day) last.items.push(s);
      else out.push({ day, items: [s] });
    }
    return out;
  }, [shown]);

  // Speed only means "stronger" at the same load, so the trend follows the latest load
  const trend = useMemo(() => {
    if (filter === "all") return { load: null as number | null, points: [] };
    const usable = shown.filter((s) => s.meanSpeed !== null && s.view === "side" && s.loadKg !== null);
    if (!usable.length) return { load: null, points: [] };
    const load = usable[0].loadKg!;
    const points = usable
      .filter((s) => Math.abs(s.loadKg! - load) <= 2.5)
      .map((s) => ({ date: s.createdAt, speed: s.meanSpeed!, load: s.loadKg, reps: s.reps }))
      .reverse();
    return { load, points };
  }, [shown, filter]);

  return (
    <main className="shell has-bar">
      <h1 className="h1">Riwayat</h1>
      <div className="chips" role="tablist">
        {FILTERS.map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? "chip on" : "chip"} onClick={() => setFilter(f)}>
            {f === "all" ? "Semua" : LIFT_LABEL[f]}
          </button>
        ))}
      </div>

      {filter !== "all" && trend.points.length >= 2 && (
        <section className="section">
          <h2 className="h2">Kecepatan naik di {trend.load} kg</h2>
          <TrendChart points={trend.points} lift={filter} />
          <p className="small muted">Beban sama, bar naik lebih cepat: kamu makin kuat. Hanya set dengan beban {trend.load} kg (±2,5 kg) yang dibandingkan.</p>
        </section>
      )}

      {error && <p className="error">{error}</p>}
      {sets === null && !error && <p className="muted">Memuat…</p>}
      {sets && shown.length === 0 && <p className="muted empty">Belum ada set{filter === "all" ? "" : ` ${LIFT_LABEL[filter]}`} yang tersimpan.</p>}

      {days.map((d) => (
        <section key={d.day} className="day-group">
          <h2 className="day-title">{d.day}</h2>
          <ul className="set-list">
            {d.items.map((s) => (
              <SetRow key={s.id} s={s} onOpen={() => onOpen(s.id)} showDate={false} />
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
