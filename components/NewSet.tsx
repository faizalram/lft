"use client";

import { useEffect, useRef, useState } from "react";
import { analyze } from "@/lib/analysis";
import type { Analysis, Lift, Track, View } from "@/lib/analysis/types";
import { api, errorMessage } from "@/lib/client";
import { rulesCoach, type Coach } from "@/lib/coach";
import { LIFT_LABEL, cameraGuide } from "@/lib/labels";
import { grabFrames, loadPose, MAX_SECONDS, openVideo, trackVideo } from "@/lib/pose";
import type { User } from "./App";
import { Back, Camera, Lock, Upload } from "./Icons";
import PlateMarker, { type PlateChoice } from "./PlateMarker";
import Report from "./Report";

type Phase = "model" | "track" | "measure" | "coach" | "save";

type Step =
  | { k: "setup" }
  | { k: "plate"; url: string }
  | { k: "run"; url: string; plate: PlateChoice | null }
  | { k: "failed"; url: string; plate: PlateChoice | null; message: string }
  | {
      k: "report";
      url: string;
      track: Track;
      analysis: Analysis;
      coach: Coach | null;
      createdAt: string;
      saved: "saving" | "saved" | "error";
      saveError?: string;
    };

const PHASES: { key: Phase; label: string }[] = [
  { key: "model", label: "Menyiapkan pelacak pose" },
  { key: "track", label: "Melacak gerakan di HP" },
  { key: "measure", label: "Mengukur tiap rep" },
  { key: "coach", label: "Coach membaca hasil" },
  { key: "save", label: "Menyimpan angka ke riwayat" },
];

export default function NewSet({
  lift,
  user,
  onUser,
  onExit,
  onHistory,
}: {
  lift: Lift;
  user: User;
  onUser: (u: User) => void;
  onExit: () => void;
  onHistory: () => void;
}) {
  const [view, setView] = useState<View>("side");
  const [load, setLoad] = useState("");
  const [height, setHeight] = useState(user.heightCm ? String(user.heightCm) : "");
  const [step, setStep] = useState<Step>({ k: "setup" });
  const [phase, setPhase] = useState<Phase>("model");
  const [progress, setProgress] = useState(0);
  const [note, setNote] = useState("");
  const abort = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);
  const record = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);

  // Start downloading the pose model while the user sets up the camera
  useEffect(() => {
    loadPose().catch(() => {});
  }, []);

  useEffect(
    () => () => {
      abort.current?.abort();
      urls.current.forEach((u) => URL.revokeObjectURL(u));
    },
    [],
  );

  const loadKg = (() => {
    const n = Number(load.replace(",", "."));
    return load.trim() && Number.isFinite(n) && n > 0 && n <= 600 ? Math.round(n * 10) / 10 : null;
  })();
  const heightCm = (() => {
    const n = Number(height);
    return Number.isInteger(n) && n >= 120 && n <= 230 ? n : null;
  })();

  function onFile(file: File | undefined) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    urls.current.push(url);
    if (heightCm && heightCm !== user.heightCm) {
      api("/api/me", { method: "PATCH", body: JSON.stringify({ heightCm }) })
        .then(() => onUser({ ...user, heightCm }))
        .catch(() => {});
    }
    if (view === "side") setStep({ k: "plate", url });
    else run(url, null);
  }

  async function run(url: string, plate: PlateChoice | null) {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setStep({ k: "run", url, plate });
    setPhase("model");
    setProgress(0);
    setNote("");
    try {
      const video = await openVideo(url);
      if (video.duration > MAX_SECONDS) setNote(`Video lebih dari ${MAX_SECONDS / 60} menit, jadi hanya ${MAX_SECONDS / 60} menit pertama yang dianalisis.`);
      await loadPose();
      if (ctrl.signal.aborted) return;
      setPhase("track");
      const track = await trackVideo(video, { plate, signal: ctrl.signal, onProgress: (d, t) => setProgress(d / t) });

      setPhase("measure");
      await new Promise((r) => setTimeout(r, 30));
      const analysis = analyze(track, lift, view, heightCm ?? user.heightCm ?? 170);
      if (!analysis.ok) {
        setStep({ k: "failed", url, plate, message: analysis.error ?? "Rep tidak terdeteksi." });
        return;
      }

      setPhase("coach");
      let coach: Coach;
      try {
        const images = await grabFrames(video, analysis.keyTimes.map((k) => k.t));
        const frames = images.map((image, i) => ({ label: analysis.keyTimes[i].label, image }));
        coach = (await api<{ coach: Coach }>("/api/coach", { method: "POST", body: JSON.stringify({ analysis, loadKg, frames }), signal: ctrl.signal })).coach;
      } catch (e) {
        if (ctrl.signal.aborted) return;
        coach = rulesCoach(analysis, `Coach AI tidak bisa dihubungi (${errorMessage(e)}), jadi saran ini dibuat dari hasil ukur saja.`);
      }

      const createdAt = new Date().toISOString();
      setPhase("save");
      setStep({ k: "report", url, track, analysis, coach, createdAt, saved: "saving" });
      save(analysis, coach);
    } catch (e) {
      if (ctrl.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
      setStep({ k: "failed", url, plate, message: errorMessage(e) });
    }
  }

  async function save(analysis: Analysis, coach: Coach | null) {
    try {
      await api("/api/sets", { method: "POST", body: JSON.stringify({ analysis, coach, loadKg }) });
      setStep((s) => (s.k === "report" ? { ...s, saved: "saved" } : s));
    } catch (e) {
      setStep((s) => (s.k === "report" ? { ...s, saved: "error", saveError: errorMessage(e) } : s));
    }
  }

  const guide = cameraGuide(lift, view);

  return (
    <main className="shell flow">
      <header className="top">
        <button
          className="icon-btn"
          aria-label="Kembali"
          onClick={() => {
            if (step.k === "setup" || step.k === "report") onExit();
            else {
              abort.current?.abort();
              setStep({ k: "setup" });
            }
          }}
        >
          <Back />
        </button>
        <span className="top-title">{LIFT_LABEL[lift]}</span>
        <span className="icon-btn" aria-hidden="true" />
      </header>

      {step.k === "setup" && (
        <>
          <div className="segmented" role="radiogroup" aria-label="Arah kamera">
            {(["side", "front"] as View[]).map((v) => (
              <button key={v} role="radio" aria-checked={view === v} className={view === v ? "seg on" : "seg"} onClick={() => setView(v)}>
                {v === "side" ? "Dari samping" : "Dari depan"}
                <span>{v === "side" ? "Analisis lengkap" : "Cek simetri"}</span>
              </button>
            ))}
          </div>

          <section className="guide">
            <CameraDiagram lift={lift} view={view} />
            <h2 className="h2">{guide.title}</h2>
            <ul>
              {guide.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>

          <div className="row-fields">
            <label className="field">
              Beban (kg)
              <input inputMode="decimal" value={load} onChange={(e) => setLoad(e.target.value)} placeholder="opsional" />
            </label>
            <label className="field">
              Tinggi badan (cm)
              <input inputMode="numeric" value={height} onChange={(e) => setHeight(e.target.value.replace(/\D/g, ""))} placeholder="mis. 172" />
            </label>
          </div>
          {!heightCm && <p className="small muted">Tinggi badan dipakai untuk skala kalau plate tidak ditandai. Tanpa itu dianggap 170 cm.</p>}

          <div className="actions">
            <button className="btn btn-primary" onClick={() => record.current?.click()}>
              <Camera /> Rekam set
            </button>
            <button className="btn" onClick={() => pick.current?.click()}>
              <Upload /> Pilih video
            </button>
          </div>
          <p className="small muted privacy">
            <Lock /> Video tidak di-upload. Analisis jalan di HP ini, lalu hanya angka dan 2–3 gambar diam yang dikirim ke AI.
          </p>
          <input ref={record} type="file" accept="video/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          <input ref={pick} type="file" accept="video/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </>
      )}

      {step.k === "plate" && <PlateMarker url={step.url} onDone={(plate) => run(step.url, plate)} />}

      {step.k === "run" && (
        <section className="running" aria-live="polite">
          <ol className="phases">
            {PHASES.map((p, i) => {
              const at = PHASES.findIndex((x) => x.key === phase);
              const state = i < at ? "done" : i === at ? "now" : "todo";
              return (
                <li key={p.key} className={`phase ${state}`}>
                  <span className="phase-dot" />
                  <span>
                    {p.label}
                    {p.key === "track" && state === "now" && <strong> {Math.round(progress * 100)}%</strong>}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <span style={{ width: `${phase === "model" ? 3 : phase === "track" ? 5 + progress * 80 : phase === "measure" ? 88 : phase === "coach" ? 94 : 99}%` }} />
          </div>
          <p className="small muted">Biarkan layar menyala dan app tetap terbuka. Lamanya tergantung HP, biasanya 1–2 menit untuk video 20 detik.</p>
          {note && <p className="small">{note}</p>}
          <button
            className="btn btn-ghost"
            onClick={() => {
              abort.current?.abort();
              setStep({ k: "setup" });
            }}
          >
            Batal
          </button>
        </section>
      )}

      {step.k === "failed" && (
        <section className="failed">
          <h2 className="h2">Belum bisa dianalisis</h2>
          <p>{step.message}</p>
          <div className="actions">
            <button className="btn btn-primary" onClick={() => setStep({ k: "setup" })}>
              Coba video lain
            </button>
            {view === "side" && (
              <button className="btn" onClick={() => setStep({ k: "plate", url: step.url })}>
                Tandai plate lagi
              </button>
            )}
            <button className="btn btn-ghost" onClick={() => run(step.url, step.plate)}>
              Ulangi analisis
            </button>
          </div>
        </section>
      )}

      {step.k === "report" && (
        <Report
          analysis={step.analysis}
          coach={step.coach}
          loadKg={loadKg}
          createdAt={step.createdAt}
          replay={{ url: step.url, track: step.track }}
          footer={
            <div className="report-foot">
              <p className="small muted save-state">
                {step.saved === "saving" && "Menyimpan ke riwayat…"}
                {step.saved === "saved" && "Tersimpan di riwayat. Videonya tetap hanya di HP ini."}
                {step.saved === "error" && (
                  <>
                    Gagal menyimpan: {step.saveError}{" "}
                    <button className="link" onClick={() => save(step.analysis, step.coach)}>
                      Coba lagi
                    </button>
                  </>
                )}
              </p>
              <div className="actions">
                <button className="btn btn-primary" onClick={() => setStep({ k: "setup" })}>
                  Analisis set berikutnya
                </button>
                <button className="btn btn-ghost" onClick={onHistory}>
                  Lihat riwayat
                </button>
              </div>
            </div>
          }
        />
      )}
    </main>
  );
}

/** Where to put the phone: a top-down sketch of camera, lifter and bar */
function CameraDiagram({ lift, view }: { lift: Lift; view: View }) {
  const side = view === "side";
  const bench = lift === "bench";
  const camY = bench && side ? 50 : 70;
  const label = bench ? "2–3 m · setinggi bangku" : "3–4 m · setinggi pinggul";

  // Bar along the camera line (side view: the plate faces the camera) or across it (front view)
  const barAlong = side;
  const barX = bench && !side ? 238 : 210;
  const barY = bench && side ? 50 : 70;

  return (
    <svg className="diagram" viewBox="0 0 320 140" role="img" aria-label={`Dilihat dari atas: HP ${side ? "di samping" : "di depan"} lifter, ${label}`}>
      <rect x="0" y="0" width="320" height="140" rx="14" className="dg-floor" />

      {/* view cone */}
      <path d={`M48 ${camY} L150 ${camY - 46} L150 ${camY + 46} Z`} className="dg-cone" />

      {/* bench */}
      {bench && (side ? <rect x="194" y="18" width="32" height="108" rx="5" className="dg-bench" /> : <rect x="140" y="56" width="132" height="28" rx="5" className="dg-bench" />)}

      {/* lifter from above */}
      {bench ? (
        side ? (
          <>
            <rect x="190" y="58" width="40" height="44" rx="12" className="dg-body" />
            <circle cx="210" cy="40" r="10" className="dg-head" />
          </>
        ) : (
          <>
            <rect x="178" y="50" width="56" height="40" rx="12" className="dg-body" />
            <circle cx="252" cy="70" r="10" className="dg-head" />
          </>
        )
      ) : side ? (
        <>
          <rect x="186" y="58" width="48" height="24" rx="11" className="dg-body" />
          <circle cx="210" cy="70" r="10" className="dg-head" />
          <path d="M205 61 L210 53 L215 61 Z" className="dg-nose" />
        </>
      ) : (
        <>
          <rect x="198" y="46" width="24" height="48" rx="11" className="dg-body" />
          <circle cx="210" cy="70" r="10" className="dg-head" />
          <path d="M201 65 L193 70 L201 75 Z" className="dg-nose" />
        </>
      )}

      {/* bar and plates */}
      {barAlong ? (
        <>
          <line x1="160" y1={barY} x2="260" y2={barY} className="dg-bar" />
          <rect x="157" y={barY - 17} width="7" height="34" rx="2" className="dg-plate" />
          <rect x="256" y={barY - 17} width="7" height="34" rx="2" className="dg-plate" />
        </>
      ) : (
        <>
          <line x1={barX} y1="20" x2={barX} y2="120" className="dg-bar" />
          <rect x={barX - 17} y="16" width="34" height="7" rx="2" className="dg-plate" />
          <rect x={barX - 17} y="117" width="34" height="7" rx="2" className="dg-plate" />
        </>
      )}

      {/* phone */}
      <rect x="30" y={camY - 13} width="14" height="26" rx="3" className="dg-phone" />
      <circle cx="44" cy={camY} r="2.5" className="dg-lens" />
      <text x="96" y={Math.min(132, camY + 62)} textAnchor="middle" className="dg-text">
        {label}
      </text>
    </svg>
  );
}
