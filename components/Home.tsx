"use client";

import { useEffect, useState } from "react";
import type { Lift } from "@/lib/analysis/types";
import { api } from "@/lib/client";
import { LIFT_LABEL } from "@/lib/labels";
import type { SetSummary } from "@/lib/sets";
import type { User } from "./App";
import { LiftIcon, Mark } from "./Icons";
import SetRow from "./SetRow";

const LIFTS: { lift: Lift; note: string }[] = [
  { lift: "squat", note: "Kedalaman, torso, bar path" },
  { lift: "bench", note: "Titik sentuh, siku, pantat" },
  { lift: "deadlift", note: "Setup, pinggul, lockout" },
];

export default function Home({
  user,
  onStart,
  onOpen,
  onAll,
}: {
  user: User;
  onStart: (lift: Lift) => void;
  onOpen: (id: string) => void;
  onAll: () => void;
}) {
  const [recent, setRecent] = useState<SetSummary[] | null>(null);

  useEffect(() => {
    api<{ sets: SetSummary[] }>("/api/sets")
      .then((r) => setRecent(r.sets.slice(0, 3)))
      .catch(() => setRecent([]));
  }, []);

  return (
    <main className="shell has-bar">
      <header className="top">
        <div className="brand">
          <Mark size={30} />
          <span className="wordmark">LFT</span>
        </div>
        <span className="muted small">Hai, {user.name}</span>
      </header>

      <h1 className="h1">Angkatan apa hari ini?</h1>
      <div className="lift-grid">
        {LIFTS.map(({ lift, note }) => (
          <button key={lift} className="lift-card" onClick={() => onStart(lift)}>
            <LiftIcon lift={lift} size={44} />
            <span className="lift-name">{LIFT_LABEL[lift]}</span>
            <span className="lift-note">{note}</span>
          </button>
        ))}
      </div>

      <section className="section">
        <div className="section-head">
          <h2 className="h2">Terakhir</h2>
          {recent && recent.length > 0 && (
            <button className="link" onClick={onAll}>
              Lihat semua
            </button>
          )}
        </div>
        {recent === null ? (
          <p className="muted small">Memuat…</p>
        ) : recent.length === 0 ? (
          <p className="muted small empty">Belum ada set. Pilih angkatan di atas, lalu rekam atau pilih video satu set.</p>
        ) : (
          <ul className="set-list">
            {recent.map((s) => (
              <SetRow key={s.id} s={s} onOpen={() => onOpen(s.id)} />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
