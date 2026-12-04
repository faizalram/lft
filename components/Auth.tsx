"use client";

import { useState, type FormEvent } from "react";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { api, errorMessage } from "@/lib/client";
import { Lock, Mark } from "./Icons";

export default function Auth({ onSignedIn }: { onSignedIn: () => void }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [invite, setInvite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn() {
    setBusy(true);
    setError("");
    try {
      const optionsJSON = await api<Parameters<typeof startAuthentication>[0]["optionsJSON"]>("/api/auth/login/options", {
        method: "POST",
      });
      const response = await startAuthentication({ optionsJSON });
      await api("/api/auth/login/verify", { method: "POST", body: JSON.stringify(response) });
      onSignedIn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function signUp(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const optionsJSON = await api<Parameters<typeof startRegistration>[0]["optionsJSON"]>("/api/auth/register/options", {
        method: "POST",
        body: JSON.stringify({ name, invite }),
      });
      const response = await startRegistration({ optionsJSON });
      await api("/api/auth/register/verify", { method: "POST", body: JSON.stringify(response) });
      onSignedIn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell auth">
      <div className="brand">
        <Mark size={44} />
        <h1 className="wordmark wordmark-lg">LFT</h1>
      </div>
      <p className="intro">Rekam satu set squat, bench atau deadlift. LFT membaca gerakanmu rep demi rep dan memberi koreksi seperti coach.</p>

      <ul className="promise">
        <li>
          <strong>Diukur, bukan ditebak.</strong> Kedalaman, bar path, kecepatan bar dan sudut punggung dihitung dari videomu.
        </li>
        <li>
          <strong>Video tetap di HP.</strong> Pelacakan pose jalan di HP. Yang dikirim hanya angka dan beberapa gambar diam untuk AI.
        </li>
      </ul>

      {mode === "signin" ? (
        <div className="form">
          <button className="btn btn-primary" onClick={signIn} disabled={busy}>
            Masuk dengan passkey
          </button>
          <p className="small muted">
            Belum punya akun?{" "}
            <button
              className="link"
              onClick={() => {
                setMode("signup");
                setError("");
              }}
            >
              Daftar pakai kode undangan
            </button>
          </p>
        </div>
      ) : (
        <form className="form" onSubmit={signUp}>
          <label>
            Nama
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" required />
          </label>
          <label>
            Kode undangan
            <input
              value={invite}
              onChange={(e) => setInvite(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              required
            />
          </label>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            Buat passkey
          </button>
          <p className="small muted">
            <Lock /> Pakai Face ID atau sidik jari, tanpa password.{" "}
            <button
              type="button"
              className="link"
              onClick={() => {
                setMode("signin");
                setError("");
              }}
            >
              Sudah punya akun
            </button>
          </p>
        </form>
      )}

      {error && <p className="error">{error}</p>}
    </main>
  );
}
