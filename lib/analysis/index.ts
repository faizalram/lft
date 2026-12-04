import { backAngle, buildBody } from "./body";
import { buildFindings, columnsFor, concentric, measureRep } from "./lifts";
import { mean, round } from "./math";
import { detectReps } from "./reps";
import type { Analysis, Lift, Rep, Stat, Track, View } from "./types";

export * from "./types";

const LIFT_NAME: Record<Lift, string> = { squat: "squat", bench: "bench press", deadlift: "deadlift" };

export function analyze(track: Track, lift: Lift, view: View, heightCm = 170): Analysis {
  const base: Analysis = {
    lift,
    view,
    ok: false,
    columns: columnsFor(lift, view),
    reps: [],
    findings: [],
    stats: [],
    series: { t: [], height: [], speed: [] },
    events: [],
    keyTimes: [],
    scale: { source: "height", cmPerPx: 0 },
    window: [0, 0],
    quality: { trackedPct: 0, notes: [] },
    meanSpeed: null,
  };

  const body = buildBody(track, lift, view, heightCm);
  if (typeof body === "string") return { ...base, error: body };

  const t0 = body.t[0];
  const out: Analysis = {
    ...base,
    side: body.side,
    window: [t0, body.t[body.t.length - 1]],
    scale: { source: body.barFromPlate ? "plate" : "height", cmPerPx: body.cmPerPxBar },
    quality: { trackedPct: body.trackedPct, notes: body.notes },
    series: {
      t: body.t.map((t) => round(t, 2)!),
      height: body.h.map((x) => round(x, 1)!),
      speed: body.v.map((x) => round(x, 2)!),
    },
  };

  const minRange = lift === "bench" ? 12 : 18;
  const found = detectReps(body.h, body.v, lift !== "deadlift", track.fps, minRange);

  // Feet stay planted during a real rep. If the gap between the ankles changes, the lifter stepped
  // (walking out, standing up after the set, leaving the frame). The gap ignores camera shake.
  const A = body.all;
  const stepTravel = (from: number, to: number) => {
    let most = 0;
    const gx = A.lAn.x[from] - A.rAn.x[from];
    const gy = A.lAn.y[from] - A.rAn.y[from];
    // Only frames where both ankles are clearly seen: from the side the far ankle is often hidden and guessed
    let seen = 0;
    for (let i = from; i <= to; i++) {
      if (A.lAn.vis[i] < 0.5 || A.rAn.vis[i] < 0.5) continue;
      seen++;
      most = Math.max(most, Math.hypot(A.lAn.x[i] - A.rAn.x[i] - gx, A.lAn.y[i] - A.rAn.y[i] - gy) / body.torsoPx);
    }
    return seen >= (to - from + 1) * 0.6 && A.lAn.vis[from] >= 0.5 && A.rAn.vis[from] >= 0.5 ? most : 0;
  };
  const footTravel = (from: number, to: number) => {
    let most = 0;
    const mx = (i: number) => (A.lAn.x[i] + A.rAn.x[i]) / 2;
    const my = (i: number) => (A.lAn.y[i] + A.rAn.y[i]) / 2;
    for (let i = from; i <= to; i++) most = Math.max(most, Math.hypot(mx(i) - mx(from), my(i) - my(from)) / body.torsoPx);
    return most;
  };
  const idx = lift === "bench" ? found : found.filter((r) => stepTravel(r.start, r.turn) < 0.3);

  if (lift === "deadlift" && view === "side" && body.barSource === "shoulder") {
    // Shoulders also rise while the hips come up in the setup, before the bar moves.
    // The bar breaks about when the back stops getting flatter, so start there.
    for (const r of idx) {
      const to = Math.round((r.start + r.turn) / 2);
      let best = r.start;
      for (let i = r.start; i <= to; i++) if (backAngle(body, i) <= backAngle(body, best) + 0.5) best = i;
      r.start = best;
    }
  }
  if (!idx.length) {
    return {
      ...out,
      error: `Tidak ada rep ${LIFT_NAME[lift]} yang terdeteksi. Pastikan bar dan badan terlihat dari awal sampai akhir rep, dan pilih jenis angkatan yang benar.`,
    };
  }

  // Camera shake shows up as the planted feet drifting during the reps
  if (lift !== "bench" && idx.some((r) => footTravel(r.start, r.turn) > 0.2)) {
    out.quality.notes.push("Kamera atau kaki tampak bergeser selama rep. Taruh HP di tempat yang diam supaya ukuran lebih akurat.");
  }

  const reps: Rep[] = [];
  let prevEnd = 0;
  idx.forEach((r, k) => {
    const m = measureRep(body, lift, r, prevEnd);
    reps.push({
      n: k + 1,
      start: round(body.t[r.start], 2)!,
      turn: round(body.t[r.turn], 2)!,
      end: round(body.t[r.end], 2)!,
      values: m.values,
      flags: m.flags,
    });
    prevEnd = r.end;
  });

  const findings = buildFindings(lift, view, reps);

  // Events for the chart
  const events: Analysis["events"] = [];
  reps.forEach((r) => {
    if (lift === "deadlift") {
      events.push({ t: r.start, label: `Rep ${r.n}: lepas` }, { t: r.turn, label: `Rep ${r.n}: lockout` });
    } else {
      events.push({ t: r.turn, label: `Rep ${r.n}: ${lift === "bench" ? "dada" : "bawah"}` }, { t: r.end, label: `Rep ${r.n}: lockout` });
    }
  });

  // Frames for the vision check: the hardest rep (slowest) at its key positions
  const hardest = reps.reduce((a, r) => ((r.values.speed ?? 9) < (a.values.speed ?? 9) ? r : a), reps[0]);
  const ri = idx[hardest.n - 1];
  const at = (i: number) => round(body.t[i], 2)!;
  const keyTimes =
    lift === "deadlift"
      ? [
          { t: at(ri.start), label: `Rep ${hardest.n}, bar mulai lepas dari lantai` },
          { t: at(Math.round((ri.start + ri.turn) / 2)), label: `Rep ${hardest.n}, tengah tarikan` },
          { t: at(Math.min(ri.end, ri.turn + 3)), label: `Rep ${hardest.n}, lockout` },
        ]
      : lift === "squat"
        ? [
            { t: at(ri.turn), label: `Rep ${hardest.n}, posisi paling bawah` },
            { t: at(Math.round((ri.turn + ri.end) / 2)), label: `Rep ${hardest.n}, tengah jalan naik` },
          ]
        : [
            { t: at(ri.start), label: `Rep ${hardest.n}, posisi atas sebelum turun` },
            { t: at(ri.turn), label: `Rep ${hardest.n}, bar di dada` },
          ];

  // Headline numbers
  const speeds = reps.map((r) => r.values.speed).filter((x): x is number => x !== null);
  const meanSpeed = speeds.length ? round(mean(speeds), 2) : null;
  const stats: Stat[] = [{ key: "reps", label: "Rep", value: String(reps.length) }];
  if (meanSpeed !== null) {
    stats.push({
      key: "speed",
      label: "Kecepatan naik rata-rata",
      value: `${meanSpeed.toFixed(2)} m/s`,
      note: body.barFromPlate ? undefined : "perkiraan",
    });
  }
  const pick = (key: string, label: string, unit: string, how: "min" | "max") => {
    const v = reps.map((r) => r.values[key]).filter((x): x is number => x !== null);
    if (v.length) stats.push({ key, label, value: `${how === "min" ? Math.min(...v) : Math.max(...v)}${unit}` });
  };
  if (view === "side") {
    if (lift === "squat") {
      const d = reps.map((r) => r.values.depth).filter((x): x is number => x !== null);
      if (d.length) {
        const shallow = Math.min(...d);
        stats.push({
          key: "depth",
          label: "Rep paling dangkal",
          value: shallow >= 0 ? `${shallow}° di bawah paralel` : `${-shallow}° di atas paralel`,
        });
      }
      pick("drift", "Bar path terlebar", " cm", "max");
    } else if (lift === "bench") {
      pick("path", "Geser bar (dada ke lockout)", " cm", "max");
      pick("pause", "Pause terlama", " s", "max");
    } else {
      pick("drift", "Bar path terlebar", " cm", "max");
      pick("lockBack", "Lockout paling condong", "°", "max");
    }
  }
  if (reps.length >= 2 && speeds.length >= 2) {
    const loss = Math.round((100 * (Math.max(...speeds) - speeds[speeds.length - 1])) / Math.max(...speeds));
    stats.push({ key: "loss", label: "Kecepatan turun", value: `${loss}%`, note: "rep tercepat ke terakhir" });
  }

  return {
    ...out,
    ok: true,
    columns: columnsFor(lift, view),
    reps,
    findings,
    stats,
    events,
    keyTimes,
    meanSpeed,
  };
}

export { concentric };
