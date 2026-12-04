"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { LIFT_LABEL } from "@/lib/labels";
import type { SavedSet } from "@/lib/sets";
import { Back, Trash } from "./Icons";
import Report from "./Report";

export default function SetView({ id, onBack }: { id: string; onBack: () => void }) {
  const [set, setSet] = useState<SavedSet | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ set: SavedSet }>(`/api/sets/${id}`)
      .then((r) => setSet(r.set))
      .catch((e) => setError(errorMessage(e)));
  }, [id]);

  async function remove() {
    if (!confirm("Hapus set ini dari riwayat?")) return;
    setBusy(true);
    try {
      await api(`/api/sets/${id}`, { method: "DELETE" });
      onBack();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <main className="shell flow">
      <header className="top">
        <button className="icon-btn" aria-label="Kembali" onClick={onBack}>
          <Back />
        </button>
        <span className="top-title">{set ? LIFT_LABEL[set.analysis.lift] : ""}</span>
        <button className="icon-btn" aria-label="Hapus set" onClick={remove} disabled={!set || busy}>
          <Trash />
        </button>
      </header>
      {error && <p className="error">{error}</p>}
      {!set && !error && <p className="muted">Memuat…</p>}
      {set && (
        <Report
          analysis={set.analysis}
          coach={set.coach}
          loadKg={set.loadKg}
          createdAt={set.createdAt}
          footer={<p className="small muted">Video tidak disimpan, jadi rekamannya hanya ada di HP tempat kamu merekam.</p>}
        />
      )}
    </main>
  );
}
