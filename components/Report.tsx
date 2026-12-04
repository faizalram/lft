"use client";

import { useRef, useState, type ReactNode } from "react";
import type { Analysis, Track } from "@/lib/analysis/types";
import type { Coach } from "@/lib/coach";
import { LIFT_LABEL, SEVERITY_LABEL, VERDICT_LABEL, VIEW_LABEL, formatDate, formatTime } from "@/lib/labels";
import { SetChart } from "./Charts";
import { SeverityIcon } from "./Icons";
import Replay, { type ReplayHandle } from "./Replay";

function fmt(v: number | null, digits: number) {
  return v === null ? "–" : v.toFixed(digits);
}

export default function Report({
  analysis,
  coach,
  coachLoading,
  loadKg,
  createdAt,
  replay,
  footer,
}: {
  analysis: Analysis;
  coach: Coach | null;
  coachLoading?: boolean;
  loadKg: number | null;
  createdAt: string;
  replay?: { url: string; track: Track };
  footer?: ReactNode;
}) {
  const player = useRef<ReplayHandle>(null);
  const [now, setNow] = useState<number | null>(null);
  const a = analysis;
  const problems = a.findings.filter((f) => f.severity !== "good");
  const good = a.findings.filter((f) => f.severity === "good");

  return (
    <div className="report">
      <header className="report-head">
        <p className="eyebrow">
          {LIFT_LABEL[a.lift]} · tampak {VIEW_LABEL[a.view].toLowerCase()} · {formatDate(createdAt)}, {formatTime(createdAt)}
        </p>
        <h1 className="h1">
          {loadKg ? `${loadKg} kg × ` : ""}
          {a.reps.length} rep
        </h1>
        {coach ? (
          <>
            <p className="verdict-line">
              <span className={`verdict verdict-${coach.verdict}`}>{VERDICT_LABEL[coach.verdict]}</span>
              <span className="headline">{coach.headline}</span>
            </p>
            <p className="summary">{coach.summary}</p>
          </>
        ) : coachLoading ? (
          <p className="muted shimmer">Coach sedang membaca hasilnya…</p>
        ) : null}
      </header>

      {replay && <Replay ref={player} url={replay.url} track={replay.track} analysis={a} onTime={setNow} />}

      <dl className="stats">
        {a.stats.map((s) => (
          <div key={s.key} className="stat">
            <dt>{s.label}</dt>
            <dd>
              {s.value}
              {s.note && <span className="stat-note">{s.note}</span>}
            </dd>
          </div>
        ))}
      </dl>

      {coach && coach.source === "ai" && coach.priorities.length > 0 && (
        <section className="section">
          <h2 className="h2">{coach.verdict === "solid" ? "Yang bisa ditingkatkan" : "Perbaiki ini dulu"}</h2>
          <ol className="priorities">
            {coach.priorities.map((p, i) => (
              <li key={i} className="priority">
                <h3>{p.title}</h3>
                {p.why && <p>{p.why}</p>}
                {p.cue && (
                  <p className="cue">
                    <span>Cue</span> {p.cue}
                  </p>
                )}
                {p.drill && (
                  <p className="drill">
                    <span>Latihan</span> {p.drill}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {coach && (coach.safety || coach.visual.length > 0) && (
        <section className="section">
          <h2 className="h2">Dari gambar</h2>
          {coach.safety && (
            <p className="safety">
              <SeverityIcon severity="risk" /> {coach.safety}
            </p>
          )}
          <ul className="visual">
            {coach.visual.map((v, i) => (
              <li key={i}>
                {v.observation} <span className="conf">keyakinan {v.confidence}</span>
              </li>
            ))}
          </ul>
          <p className="small muted">Dibaca AI dari {a.keyTimes.length} gambar diam rep terberat. Anggap sebagai pendapat kedua, bukan ukuran.</p>
        </section>
      )}

      <section className="section">
        <h2 className="h2">Hasil ukur</h2>
        <ul className="findings">
          {[...problems, ...good].map((f) => (
            <li key={f.id} className={`finding sev-${f.severity}`}>
              <span className="finding-icon">
                <SeverityIcon severity={f.severity} />
              </span>
              <div>
                <p className="finding-title">
                  {f.title}
                  <span className="sev-label">{SEVERITY_LABEL[f.severity]}</span>
                </p>
                <p className="finding-detail">
                  {f.detail}
                  {f.severity !== "good" && a.reps.length > 1 && <span className="muted"> Rep {f.reps.join(", ")}.</span>}
                </p>
                {f.cue && f.severity !== "good" && !(coach?.source === "ai" && coach.priorities.some((p) => p.title === f.title)) && (
                  <p className="finding-cue">
                    <span>Cue</span> {f.cue}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="section">
        <h2 className="h2">Per rep</h2>
        <div className="table-wrap">
          <table className="reps">
            <thead>
              <tr>
                <th scope="col">Rep</th>
                {a.columns.map((c) => (
                  <th key={c.key} scope="col">
                    {c.label}
                    <span>{c.unit}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {a.reps.map((r) => (
                <tr key={r.n} className={r.flags.length ? "flagged" : ""}>
                  <th scope="row">
                    {replay ? (
                      <button className="link" onClick={() => player.current?.seek(r.start - 0.4)}>
                        {r.n}
                      </button>
                    ) : (
                      r.n
                    )}
                  </th>
                  {a.columns.map((c) => (
                    <td key={c.key}>{fmt(r.values[c.key] ?? null, c.digits)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {a.lift === "squat" && a.view === "side" && <p className="small muted">Kedalaman: angka positif berarti pinggul di bawah lutut (di bawah paralel).</p>}
        {a.lift !== "bench" && a.view === "side" && <p className="small muted">Sudut punggung diukur dari lantai: 90° tegak, di atas 90° condong ke belakang.</p>}
        {a.lift === "bench" && a.view === "side" && <p className="small muted">Titik sentuh: 0% di bahu, 100% di pinggul. Sekitar 15–45% itu dada tengah-bawah.</p>}
      </section>

      <section className="section">
        <h2 className="h2">Gerak bar</h2>
        <SetChart analysis={a} onSeek={replay ? (t) => player.current?.seek(t) : undefined} cursor={now} />
      </section>

      <section className="section how">
        <h2 className="h2">Cara mengukur</h2>
        <ul className="small muted">
          <li>
            Pose dilacak di HP ({a.quality.trackedPct}% frame terbaca), sisi {a.side === "left" ? "kiri" : "kanan"} badan yang menghadap kamera.
          </li>
          <li>{a.scale.source === "plate" ? "Bar dilacak dari plate yang kamu tandai, skala dari diameter plate." : "Bar diperkirakan dari posisi badan, skala dari tinggi badan."}</li>
          {a.quality.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
          {coach?.note && <li>{coach.note}</li>}
          {coach?.source === "ai" && <li>Saran ditulis AI berdasarkan angka di atas. Angka tetap yang jadi patokan.</li>}
        </ul>
      </section>

      {footer}
    </div>
  );
}
