"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import type { User } from "./App";

export default function Profile({ user, onUser, onSignedOut }: { user: User; onUser: (u: User) => void; onSignedOut: () => void }) {
  const [height, setHeight] = useState(user.heightCm ? String(user.heightCm) : "");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setMsg("");
    try {
      const h = Number(height);
      await api("/api/me", { method: "PATCH", body: JSON.stringify({ heightCm: h }) });
      onUser({ ...user, heightCm: h });
      setMsg("Tersimpan.");
    } catch (e) {
      setMsg(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    onSignedOut();
  }

  return (
    <main className="shell has-bar">
      <h1 className="h1">{user.name}</h1>

      <section className="section">
        <label className="field">
          Tinggi badan (cm)
          <input inputMode="numeric" value={height} onChange={(e) => setHeight(e.target.value.replace(/\D/g, ""))} placeholder="mis. 172" />
        </label>
        <p className="small muted">Dipakai sebagai skala kalau plate tidak ditandai di video.</p>
        <button className="btn" onClick={save} disabled={busy || !height}>
          Simpan
        </button>
        {msg && <p className="small">{msg}</p>}
      </section>

      <section className="section">
        <h2 className="h2">Privasi</h2>
        <ul className="small muted plain">
          <li>Video tidak pernah di-upload. Pose dilacak di HP ini.</li>
          <li>Yang dikirim ke AI: angka hasil ukur dan 2–3 gambar diam dari rep terberat. Gambar tidak disimpan.</li>
          <li>Yang disimpan di riwayat: angka dan teks saran saja.</li>
        </ul>
      </section>

      <section className="section">
        <h2 className="h2">Tips rekam</h2>
        <ul className="small muted plain">
          <li>HP disandarkan, bukan dipegang. Kamera yang goyang bikin bar path dan kecepatan meleset.</li>
          <li>Dari samping: kamera tegak lurus, setinggi pinggul (bench: setinggi bangku), 3–4 meter.</li>
          <li>Tandai plate saat diminta. Itu yang membuat angka cm dan m/s akurat.</li>
          <li>Pakai baju yang kontras dengan latar supaya pose lebih mudah dilacak.</li>
        </ul>
      </section>

      <button className="btn btn-ghost" onClick={signOut}>
        Keluar
      </button>
    </main>
  );
}
