/**
 * Per-lift measurements and the rules that turn them into findings.
 * Thresholds are for general strength training: parallel-ish squat depth is fine,
 * the focus is safety and consistency, not competition rules.
 */
import { backAngle, type Body } from "./body";
import { angleAt, argMax, deg, mean, percentile, round } from "./math";
import type { RepIdx } from "./reps";
import type { Column, Finding, Lift, Rep, Severity } from "./types";

type Values = Record<string, number | null>;
interface RepCalc {
  values: Values;
  flags: string[];
}

const col = (key: string, label: string, unit: string, digits = 0): Column => ({ key, label, unit, digits });

/** Index range of the lifting (concentric) part of a rep */
export function concentric(lift: Lift, r: RepIdx): [number, number] {
  return lift === "deadlift" ? [r.start, r.turn] : [r.turn, r.end];
}

function speedStats(b: Body, from: number, to: number) {
  const dur = b.t[to] - b.t[from];
  const travel = b.h[to] - b.h[from];
  const meanV = dur > 0 ? Math.abs(travel) / 100 / dur : NaN;
  let peak = 0;
  let minV = Infinity;
  let minAt = NaN;
  for (let i = from; i <= to; i++) {
    peak = Math.max(peak, b.v[i]);
    const f = travel ? (b.h[i] - b.h[from]) / travel : 0;
    if (f > 0.12 && f < 0.85 && b.v[i] < minV) {
      minV = b.v[i];
      minAt = f;
    }
  }
  return { dur, travelCm: Math.abs(travel), meanV, peak, minV: Number.isFinite(minV) ? minV : NaN, minAt };
}

/** first index from `from` where the bar has covered `frac` of the travel to `to` */
function atTravel(b: Body, from: number, to: number, frac: number): number {
  const target = b.h[from] + (b.h[to] - b.h[from]) * frac;
  const up = b.h[to] >= b.h[from];
  for (let i = from; i <= to; i++) if (up ? b.h[i] >= target : b.h[i] <= target) return i;
  return to;
}

const sec = (b: Body, s: number) => Math.max(1, Math.round(s / b.dt));

/* ---------------- Side view ---------------- */

function squatSide(b: Body, r: RepIdx): RepCalc {
  const flags: string[] = [];
  const { j } = b;
  // Lowest hip position near the bottom of the bar
  const lo = Math.max(r.start, r.turn - sec(b, 0.3));
  const hiI = Math.min(r.end, r.turn + sec(b, 0.3));
  const bottom = argMax(j.hip.y, lo, hiI);
  const depth = deg(Math.atan2(j.hip.y[bottom] - j.kn.y[bottom], Math.abs(j.hip.x[bottom] - j.kn.x[bottom])));
  const torso = backAngle(b, bottom);

  // Hips rising faster than the chest out of the hole ("good morning")
  const half = atTravel(b, r.turn, r.end, 0.5);
  const hipRise = j.hip.y[bottom] - j.hip.y[half];
  const shRise = j.sh.y[bottom] - j.sh.y[half];
  const ratio = hipRise / Math.max(shRise, b.torsoPx * 0.02);
  let minBack = torso;
  for (let i = bottom; i <= half; i++) minBack = Math.min(minBack, backAngle(b, i));
  const backDrop = torso - minBack;

  // Bar over midfoot
  const mid = (i: number) => (j.heel.x[i] + j.toe.x[i]) / 2;
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = r.start; i <= r.end; i++) {
    minX = Math.min(minX, b.bar.x[i]);
    maxX = Math.max(maxX, b.bar.x[i]);
  }
  const drift = (maxX - minX) * b.cmPerPxBar;
  const offset = b.facing * (b.bar.x[bottom] - mid(bottom)) * b.cmPerPxBar;

  // Heels: rise relative to the start of the rep
  const heel0 = j.heel.y[r.start];
  let heelMin = heel0;
  for (let i = r.start; i <= r.end; i++) if (j.heel.vis[i] > 0.5) heelMin = Math.min(heelMin, j.heel.y[i]);
  const heelLift = (heel0 - heelMin) / b.torsoPx;

  const s = speedStats(b, r.turn, r.end);

  if (depth < -15) flags.push("squat_high");
  else if (depth < -5) flags.push("squat_near");
  if (ratio > 1.6 && backDrop > 10) flags.push("good_morning");
  if (torso < 35) flags.push("torso_low");
  if (drift > 10 && b.barXValid) flags.push("bar_drift");
  if (b.barFromPlate && offset > 10) flags.push("bar_forward");
  if (heelLift > 0.08) flags.push("heel_lift");
  if (s.minV < 0.06) flags.push("grind");

  return {
    flags,
    values: {
      depth: round(depth),
      torso: round(torso),
      hipRatio: round(ratio, 1),
      drift: b.barXValid ? round(drift) : null,
      speed: round(s.meanV, 2),
      ascent: round(s.dur, 1),
      descent: round(b.t[r.turn] - b.t[r.start], 1),
      minV: round(s.minV, 2),
      minAt: round(s.minAt * 100),
      backDrop: round(backDrop),
      heelCm: round(heelLift * b.torsoPx * b.cmPerPxBody),
    },
  };
}

function benchSide(b: Body, r: RepIdx): RepCalc {
  const flags: string[] = [];
  const { j } = b;
  // Position along the torso: 0 at the shoulder, 1 at the hip
  const along = (i: number) => (j.sh.x[i] - b.bar.x[i]) / (j.sh.x[i] - j.hip.x[i] || 1);
  const touch = along(r.turn);
  const lockPos = along(r.end);
  const path = Math.abs(b.bar.x[r.end] - b.bar.x[r.turn]) * b.cmPerPxBar;
  const elbow = angleAt(j.sh.x[r.end], j.sh.y[r.end], j.el.x[r.end], j.el.y[r.end], j.wr.x[r.end], j.wr.y[r.end]);
  // Forearm from vertical at the bottom; positive = wrist toward the head
  const forearm = deg(Math.atan2(b.facing * (j.wr.x[r.turn] - j.el.x[r.turn]), j.el.y[r.turn] - j.wr.y[r.turn]));

  // Hips leaving the bench
  const base = j.hip.y[r.start];
  let hipMin = base;
  for (let i = r.start; i <= r.end; i++) hipMin = Math.min(hipMin, j.hip.y[i]);
  const butt = (base - hipMin) / b.torsoPx;

  // Pause on the chest
  let p0 = r.turn;
  let p1 = r.turn;
  while (p0 > r.start && Math.abs(b.v[p0 - 1]) < 0.05) p0--;
  while (p1 < r.end && Math.abs(b.v[p1 + 1]) < 0.05) p1++;
  const pause = b.t[p1] - b.t[p0];
  let downFast = 0;
  for (let i = Math.max(r.start, r.turn - sec(b, 0.25)); i < r.turn; i++) downFast = Math.max(downFast, -b.v[i]);

  const s = speedStats(b, r.turn, r.end);

  const xOk = b.barXValid;
  const wristOk = j.wr.vis[r.turn] > 0.4 && j.wr.vis[r.end] > 0.4;
  if (xOk && touch < 0.05) flags.push("touch_high");
  if (xOk && touch > 0.6) flags.push("touch_low");
  if (xOk && lockPos > 0.3) flags.push("lock_forward");
  if (wristOk && elbow < 155) flags.push("bench_soft_lock");
  if (wristOk && Math.abs(forearm) > 22) flags.push(forearm > 0 ? "forearm_tucked" : "forearm_flared");
  if (butt > 0.1) flags.push("butt_lift");
  if (pause < 0.1 && downFast > 0.6) flags.push("bounce");
  if (s.minV < 0.06) flags.push("grind");

  return {
    flags,
    values: {
      touch: xOk ? round(touch * 100) : null,
      lockPos: xOk ? round(lockPos * 100) : null,
      path: xOk ? round(path) : null,
      elbow: wristOk ? round(elbow) : null,
      forearm: wristOk ? round(forearm) : null,
      buttCm: round(butt * b.torsoPx * b.cmPerPxBody),
      pause: round(pause, 1),
      speed: round(s.meanV, 2),
      ascent: round(s.dur, 1),
      descent: round(b.t[r.turn] - b.t[r.start], 1),
      minV: round(s.minV, 2),
      minAt: round(s.minAt * 100),
    },
  };
}

function deadliftSide(b: Body, r: RepIdx, prevEnd: number): RepCalc {
  const flags: string[] = [];
  const { j } = b;
  const brk = r.start;
  const backBreak = backAngle(b, brk);

  // Setup: did the hips sink and then rise again before the bar moved?
  const setupFrom = Math.max(prevEnd, brk - sec(b, 2));
  let backMax = backBreak;
  let hipLow = j.hip.y[brk];
  for (let i = setupFrom; i <= brk; i++) {
    backMax = Math.max(backMax, backAngle(b, i));
    hipLow = Math.max(hipLow, j.hip.y[i]);
  }
  const setupBackDrop = backMax - backBreak;
  const setupHipRise = (hipLow - j.hip.y[brk]) / b.torsoPx;

  // First 40% of the pull: hips vs shoulders
  const k = atTravel(b, brk, r.turn, 0.4);
  const hipRise = j.hip.y[brk] - j.hip.y[k];
  const shRise = j.sh.y[brk] - j.sh.y[k];
  const ratio = hipRise / Math.max(shRise, b.torsoPx * 0.02);
  let minBack = backBreak;
  for (let i = brk; i <= k; i++) minBack = Math.min(minBack, backAngle(b, i));
  const backDrop = backBreak - minBack;

  // Bar path: horizontal distance from where it left the floor
  let away = 0;
  let toward = 0;
  for (let i = brk; i <= r.turn; i++) {
    const dx = b.facing * (b.bar.x[i] - b.bar.x[brk]) * b.cmPerPxBar;
    away = Math.max(away, dx);
    toward = Math.max(toward, -dx);
  }
  const drift = Math.max(away, toward);

  // Lockout: most upright point shortly after the bar reaches the top
  const lockTo = Math.min(r.end, r.turn + sec(b, 0.6));
  let lockI = r.turn;
  for (let i = r.turn; i <= lockTo; i++) if (backAngle(b, i) > backAngle(b, lockI)) lockI = i;
  const lockBack = backAngle(b, lockI);
  const lockHip = angleAt(j.sh.x[lockI], j.sh.y[lockI], j.hip.x[lockI], j.hip.y[lockI], j.kn.x[lockI], j.kn.y[lockI]);

  const s = speedStats(b, brk, r.turn);

  if (setupBackDrop > 12 && setupHipRise > 0.15) flags.push("setup_squat");
  if (backBreak < 15) flags.push("dl_hips_high");
  // With the shoulder stand-in the floor break is placed where the back stops flattening, so hip shoot can't be judged
  const canJudgeHips = b.barSource !== "shoulder";
  if (canJudgeHips && ratio > 1.3 && backDrop > 8) flags.push("hip_shoot");
  if (b.barXValid && away > 8) flags.push("bar_away");
  if (lockBack > 102) flags.push("lean_back");
  if (lockBack < 78) flags.push("soft_lockout");
  if (s.minV < 0.06) flags.push("grind");

  return {
    flags,
    values: {
      backBreak: round(backBreak),
      setupBackDrop: round(setupBackDrop),
      hipRatio: canJudgeHips ? round(ratio, 1) : null,
      backDrop: canJudgeHips ? round(backDrop) : null,
      drift: b.barXValid ? round(drift) : null,
      away: b.barXValid ? round(away) : null,
      speed: round(s.meanV, 2),
      ascent: round(s.dur, 1),
      lower: round(b.t[r.end] - b.t[r.turn], 1),
      minV: round(s.minV, 2),
      minAt: round(s.minAt * 100),
      lockBack: round(lockBack),
      lockHip: round(lockHip),
    },
  };
}

/* ---------------- Front view ---------------- */

function front(b: Body, lift: Lift, r: RepIdx): RepCalc {
  const flags: string[] = [];
  const A = b.all;
  const [c0, c1] = concentric(lift, r);
  const tiltOf = (l: { x: number[]; y: number[] }, rr: { x: number[]; y: number[] }, i: number) =>
    deg(Math.atan2(l.y[i] - rr.y[i], Math.abs(l.x[i] - rr.x[i])));

  // Bar tilt relative to the floor line (ankles) or the hips on the bench; positive = lifter's left side lower
  const rel: number[] = [];
  for (let i = c0; i <= c1; i++) {
    const bar = lift === "squat" ? tiltOf(A.lSh, A.rSh, i) : tiltOf(A.lWr, A.rWr, i);
    const ref = lift === "bench" ? tiltOf(A.lSh, A.rSh, r.start) : tiltOf(A.lAn, A.rAn, i);
    rel.push(bar - ref);
  }
  // A sustained tilt, not a one-frame wobble
  const hiT = percentile(rel, 0.85);
  const loT = percentile(rel, 0.15);
  const tilt = Math.abs(hiT) >= Math.abs(loT) ? hiT : loT;
  if (Math.abs(tilt) > 7) flags.push(tilt > 0 ? "tilt_left" : "tilt_right");

  const values: Values = { tilt: round(tilt, 1) };

  if (lift !== "bench") {
    const hipW = Math.abs(A.lHip.x[r.start] - A.rHip.x[r.start]) || b.torsoPx * 0.4;
    const midX = (i: number) => (A.lHip.x[i] + A.rHip.x[i]) / 2 - (A.lAn.x[i] + A.rAn.x[i]) / 2;
    const leftDir = Math.sign(A.lHip.x[r.start] - A.rHip.x[r.start]) || 1;
    let shift = 0;
    for (let i = r.start; i <= r.end; i++) {
      const d = ((midX(i) - midX(r.start)) * leftDir) / hipW;
      if (Math.abs(d) > Math.abs(shift)) shift = d;
    }
    if (Math.abs(shift) > 0.25) flags.push(shift > 0 ? "shift_left" : "shift_right");

    const kneeRatio = (i: number) => Math.abs(A.lKn.x[i] - A.rKn.x[i]) / (Math.abs(A.lAn.x[i] - A.rAn.x[i]) || 1);
    // Compare with standing tall (squat: top before the rep, deadlift: lockout), over the hardest part of the lift
    const standing = kneeRatio(lift === "squat" ? r.start : r.turn);
    const hardTo = c0 + Math.round((c1 - c0) * 0.6);
    let minRatio = Infinity;
    for (let i = c0; i <= hardTo; i++) minRatio = Math.min(minRatio, kneeRatio(i));
    const base = standing || 1;
    if (minRatio < 0.88 * base && minRatio < 1.0) flags.push("knee_cave");
    values.shift = round(shift * 100);
    values.knee = round(minRatio / base, 2);
  }

  const s = speedStats(b, c0, c1);
  values.speed = round(s.meanV, 2);
  values.ascent = round(s.dur, 1);
  return { flags, values };
}

/* ---------------- Columns per lift/view ---------------- */

export function columnsFor(lift: Lift, view: "side" | "front"): Column[] {
  if (view === "front") {
    return lift === "bench"
      ? [col("tilt", "Bar miring", "°", 1), col("speed", "Kecepatan naik", "m/s", 2), col("ascent", "Waktu naik", "s", 1)]
      : [
          col("tilt", "Bar miring", "°", 1),
          col("shift", "Geser pinggul", "% lebar pinggul"),
          col("knee", "Jarak lutut", "× awal", 2),
          col("speed", "Kecepatan naik", "m/s", 2),
        ];
  }
  if (lift === "squat")
    return [
      col("depth", "Kedalaman", "°"),
      col("torso", "Sudut torso di bawah", "°"),
      col("speed", "Kecepatan naik", "m/s", 2),
      col("ascent", "Waktu naik", "s", 1),
    ];
  if (lift === "bench")
    return [
      col("touch", "Titik sentuh", "% torso"),
      col("pause", "Pause", "s", 1),
      col("speed", "Kecepatan naik", "m/s", 2),
      col("ascent", "Waktu naik", "s", 1),
    ];
  return [
    col("backBreak", "Punggung saat lepas", "°"),
    col("drift", "Bar path", "cm"),
    col("speed", "Kecepatan naik", "m/s", 2),
    col("lockBack", "Lockout", "°"),
  ];
}

export function measureRep(b: Body, lift: Lift, r: RepIdx, prevEnd: number): RepCalc {
  if (b.view === "front") return front(b, lift, r);
  if (lift === "squat") return squatSide(b, r);
  if (lift === "bench") return benchSide(b, r);
  return deadliftSide(b, r, prevEnd);
}

/* ---------------- Findings ---------------- */

interface Rule {
  severity: Severity;
  title: string;
  detail: (reps: Rep[], hit: Rep[]) => string;
  cue: string;
}

const worst = (hit: Rep[], key: string, pick: "max" | "min" = "max") => {
  const v = hit.map((r) => r.values[key]).filter((x): x is number => x !== null);
  if (!v.length) return NaN;
  return pick === "max" ? Math.max(...v) : Math.min(...v);
};

const STALL_WHERE = (lift: Lift, f: number) => {
  if (lift === "deadlift") return f < 45 ? "di bawah lutut" : f < 65 ? "sekitar lutut" : "menjelang lockout";
  if (lift === "squat") return f < 35 ? "tepat keluar dari bawah" : f < 65 ? "di tengah jalan naik" : "menjelang berdiri";
  return f < 35 ? "tepat setelah lepas dari dada" : f < 65 ? "di tengah jalan" : "menjelang lockout";
};

function rules(lift: Lift): Record<string, Rule> {
  return {
    squat_high: {
      severity: "warn",
      title: "Squat kurang dalam",
      detail: (_, hit) => `Pinggul berhenti sekitar ${Math.abs(worst(hit, "depth", "min"))}° di atas paralel.`,
      cue: "Turun sampai lipatan pinggul sejajar lutut. Kurangi beban sedikit kalau perlu supaya bisa dalam.",
    },
    squat_near: {
      severity: "info",
      title: "Hampir paralel",
      detail: (_, hit) => `Paha masih sedikit di atas paralel (sekitar ${Math.abs(worst(hit, "depth", "min"))}°). Untuk latihan umum ini masih wajar.`,
      cue: "Kalau mobilitas cukup, turun sedikit lagi sampai paralel.",
    },
    good_morning: {
      severity: "warn",
      title: "Pinggul naik duluan saat berdiri",
      detail: (_, hit) =>
        `Di awal naik, pinggul naik sekitar ${worst(hit, "hipRatio")}× lebih cepat dari bahu dan torso turun ${worst(hit, "backDrop")}°. Beban pindah ke punggung bawah.`,
      cue: "Dorong punggung atas ke bar dan dada naik bareng pinggul. Coba pause squat dan tempo squat.",
    },
    torso_low: {
      severity: "info",
      title: "Torso sangat condong di bawah",
      detail: (_, hit) => `Sudut torso turun sampai ${worst(hit, "torso", "min")}° dari lantai.`,
      cue: "Untuk high bar, jaga dada lebih tegak. Untuk low bar ini lebih wajar.",
    },
    bar_drift: {
      severity: "warn",
      title: "Bar bergeser maju-mundur",
      detail: (_, hit) => `Bar bergeser sampai ${worst(hit, "drift")} cm secara horizontal.`,
      cue: "Jaga bar tetap di atas tengah kaki dari awal sampai akhir.",
    },
    bar_forward: {
      severity: "warn",
      title: "Bar di depan tengah kaki",
      detail: () => "Di posisi bawah, bar ada di depan tengah telapak kaki. Keseimbangan pindah ke jari kaki.",
      cue: "Berat di tengah kaki: tumit, pangkal jempol dan kelingking tetap menapak.",
    },
    heel_lift: {
      severity: "warn",
      title: "Tumit terangkat",
      detail: (_, hit) => `Tumit naik sekitar ${worst(hit, "heelCm")} cm.`,
      cue: "Tekan tumit ke lantai. Kalau pergelangan kaki kaku, coba sepatu angkat beban atau lebarkan stance sedikit.",
    },
    grind: {
      severity: "info",
      title: "Hampir macet",
      detail: (_, hit) => {
        const r = hit.reduce((a, x) => ((x.values.minV ?? 9) < (a.values.minV ?? 9) ? x : a), hit[0]);
        return `Kecepatan bar turun sampai ${r.values.minV} m/s ${STALL_WHERE(lift, r.values.minAt ?? 50)} (rep ${r.n}). Set ini dekat batas kemampuan.`;
      },
      cue:
        lift === "deadlift"
          ? "Latih titik lemah ini dengan paused deadlift atau deficit deadlift."
          : lift === "squat"
            ? "Latih dengan pause squat dan pin squat di titik ini."
            : "Latih dengan paused bench dan pin press di titik ini.",
    },
    touch_high: {
      severity: "warn",
      title: "Bar turun terlalu tinggi",
      detail: () => "Bar menyentuh dekat bahu atau leher, bukan dada tengah-bawah. Bahu menanggung beban lebih besar.",
      cue: "Turunkan bar ke garis puting atau sedikit di bawahnya. Siku sedikit masuk, jangan dibuka lebar.",
    },
    touch_low: {
      severity: "info",
      title: "Bar turun terlalu rendah",
      detail: () => "Bar menyentuh dekat perut.",
      cue: "Arahkan bar ke dada bagian bawah, sekitar ujung tulang dada.",
    },
    lock_forward: {
      severity: "info",
      title: "Lockout di atas dada",
      detail: () => "Saat lengan lurus, bar ada di atas dada, bukan di atas bahu.",
      cue: "Dorong bar sedikit ke arah kepala sampai berada di atas bahu saat lockout.",
    },
    bench_soft_lock: {
      severity: "info",
      title: "Lockout belum penuh",
      detail: (_, hit) => `Siku hanya lurus sampai ${worst(hit, "elbow", "min")}°.`,
      cue: "Selesaikan tiap rep sampai siku lurus sebelum turun lagi.",
    },
    forearm_tucked: {
      severity: "info",
      title: "Siku terlalu masuk",
      detail: (_, hit) => `Di bawah, lengan bawah miring ${worst(hit, "forearm")}° dari tegak. Siku ada di bawah bar.`,
      cue: "Biarkan siku sedikit terbuka supaya lengan bawah tegak lurus di bawah bar.",
    },
    forearm_flared: {
      severity: "warn",
      title: "Siku terlalu terbuka",
      detail: (_, hit) => `Di bawah, lengan bawah miring ${Math.abs(worst(hit, "forearm", "min"))}° dari tegak.`,
      cue: "Tarik siku sedikit ke arah badan (sekitar 45-70° dari badan) supaya bahu lebih aman.",
    },
    butt_lift: {
      severity: "warn",
      title: "Pantat terangkat dari bangku",
      detail: (_, hit) => `Pinggul naik sekitar ${worst(hit, "buttCm")} cm saat mendorong.`,
      cue: "Dorong kaki ke lantai ke arah belakang, bukan ke atas. Pantat tetap menempel.",
    },
    bounce: {
      severity: "info",
      title: "Bar dipantulkan dari dada",
      detail: () => "Bar turun cepat lalu langsung memantul tanpa jeda.",
      cue: "Turun terkontrol dan sentuh dada dengan ringan. Kalau perlu, latih dengan jeda 1 detik.",
    },
    setup_squat: {
      severity: "info",
      title: "Pinggul turun lalu naik lagi sebelum bar lepas",
      detail: (_, hit) => `Sebelum bar lepas, sudut punggung berubah sekitar ${worst(hit, "setupBackDrop")}° karena pinggul naik lagi. Posisi squat di awal tidak terpakai.`,
      cue: "Set posisi pinggul sekali, tarik slack dari bar, lalu dorong lantai. Jangan turun-naik dulu.",
    },
    dl_hips_high: {
      severity: "info",
      title: "Pinggul tinggi saat bar lepas",
      detail: (_, hit) => `Punggung hampir datar (${worst(hit, "backBreak", "min")}° dari lantai) saat bar lepas.`,
      cue: "Turunkan pinggul sedikit sampai tulang kering menyentuh bar dan dada terangkat.",
    },
    hip_shoot: {
      severity: "warn",
      title: "Pinggul naik duluan",
      detail: (_, hit) => `Di awal tarikan, pinggul naik ${worst(hit, "hipRatio")}× lebih cepat dari bahu dan punggung turun ${worst(hit, "backDrop")}°.`,
      cue: "Dorong lantai dengan kaki sambil dada dan pinggul naik bersama. Coba paused deadlift di bawah lutut.",
    },
    bar_away: {
      severity: "warn",
      title: "Bar menjauh dari badan",
      detail: (_, hit) => `Bar bergeser sampai ${worst(hit, "away")} cm ke depan dari titik awal.`,
      cue: "Tarik bar menempel ke tulang kering dan paha. Ketiak dikunci, seperti menekan bar ke badan.",
    },
    lean_back: {
      severity: "warn",
      title: "Condong ke belakang saat lockout",
      detail: (_, hit) => `Badan condong ke belakang sampai ${worst(hit, "lockBack") - 90}° melewati tegak.`,
      cue: "Selesaikan dengan mengencangkan pantat sampai berdiri tegak. Jangan menarik bahu ke belakang.",
    },
    soft_lockout: {
      severity: "warn",
      title: "Lockout belum tegak",
      detail: (_, hit) => `Badan masih condong ke depan (${worst(hit, "lockBack", "min")}° dari lantai) di posisi atas.`,
      cue: "Dorong pinggul ke depan sampai berdiri tegak, lutut dan pinggul terkunci.",
    },
    tilt_left: {
      severity: "warn",
      title: "Bar miring, sisi kiri lebih rendah",
      detail: (_, hit) => `Bar miring sampai ${Math.abs(worst(hit, "tilt"))}° saat naik.`,
      cue: "Cek posisi tangan simetris dari ring di bar dan dorong rata dengan kedua sisi.",
    },
    tilt_right: {
      severity: "warn",
      title: "Bar miring, sisi kanan lebih rendah",
      detail: (_, hit) => `Bar miring sampai ${Math.abs(worst(hit, "tilt", "min"))}° saat naik.`,
      cue: "Cek posisi tangan simetris dari ring di bar dan dorong rata dengan kedua sisi.",
    },
    shift_left: {
      severity: "warn",
      title: "Pinggul bergeser ke kiri",
      detail: (_, hit) => `Pinggul bergeser sekitar ${Math.abs(worst(hit, "shift"))}% lebar pinggul ke kiri.`,
      cue: "Tekan kedua kaki sama kuat. Kalau sering terjadi, cek mobilitas pinggul dan latih unilateral (split squat).",
    },
    shift_right: {
      severity: "warn",
      title: "Pinggul bergeser ke kanan",
      detail: (_, hit) => `Pinggul bergeser sekitar ${Math.abs(worst(hit, "shift", "min"))}% lebar pinggul ke kanan.`,
      cue: "Tekan kedua kaki sama kuat. Kalau sering terjadi, cek mobilitas pinggul dan latih unilateral (split squat).",
    },
    knee_cave: {
      severity: "warn",
      title: "Lutut masuk ke dalam",
      detail: (_, hit) => `Jarak lutut menyempit sampai ${worst(hit, "knee", "min")}× dari awal saat naik.`,
      cue: "Dorong lutut ke arah jari kaki, seperti merobek lantai ke samping.",
    },
  };
}

/** What went well, when the matching problem never showed up */
function positives(lift: Lift, view: "side" | "front", reps: Rep[], flagged: Set<string>): Finding[] {
  const out: Finding[] = [];
  const all = reps.map((r) => r.n);
  const add = (id: string, title: string, detail: string) =>
    out.push({ id, severity: "good", title, detail, cue: "", reps: all });
  if (view === "front") {
    if (!flagged.has("tilt_left") && !flagged.has("tilt_right")) add("ok_tilt", "Bar rata", "Bar tetap rata kiri-kanan sepanjang naik.");
    if (lift !== "bench" && !flagged.has("knee_cave")) add("ok_knee", "Lutut stabil", "Lutut tidak masuk ke dalam saat naik.");
    if (lift !== "bench" && !flagged.has("shift_left") && !flagged.has("shift_right")) add("ok_shift", "Pinggul di tengah", "Pinggul tidak bergeser ke satu sisi.");
    return out;
  }
  if (lift === "squat") {
    if (!flagged.has("squat_high") && !flagged.has("squat_near")) add("ok_depth", "Kedalaman cukup", "Setiap rep sampai paralel atau lebih dalam.");
    if (!flagged.has("good_morning")) add("ok_hips", "Dada dan pinggul naik bareng", "Tidak ada good morning saat keluar dari bawah.");
    if (!flagged.has("bar_drift") && reps.some((r) => r.values.drift !== null)) add("ok_path", "Bar path stabil", `Bar bergeser paling jauh ${Math.max(...reps.map((r) => r.values.drift ?? 0))} cm.`);
  } else if (lift === "bench") {
    if (!flagged.has("touch_high") && !flagged.has("touch_low") && reps.some((r) => r.values.touch !== null)) add("ok_touch", "Titik sentuh pas", "Bar turun ke dada tengah-bawah.");
    if (!flagged.has("butt_lift")) add("ok_butt", "Pantat tetap di bangku", "Pinggul tidak terangkat saat mendorong.");
  } else {
    if (!flagged.has("hip_shoot") && reps.some((r) => r.values.hipRatio !== null)) add("ok_hips", "Pinggul dan bahu naik bersama", "Tidak ada pinggul naik duluan di awal tarikan.");
    if (!flagged.has("bar_away") && reps.some((r) => r.values.drift !== null)) add("ok_path", "Bar dekat badan", `Bar bergeser paling jauh ${Math.max(...reps.map((r) => r.values.drift ?? 0))} cm dari titik awal.`);
    if (!flagged.has("lean_back") && !flagged.has("soft_lockout")) add("ok_lock", "Lockout tegak", "Berdiri tegak tanpa condong ke belakang.");
  }
  return out;
}

const ORDER: Record<Severity, number> = { risk: 0, warn: 1, info: 2, good: 3 };

export function buildFindings(lift: Lift, view: "side" | "front", reps: Rep[]): Finding[] {
  const catalog = rules(lift);
  const byFlag = new Map<string, Rep[]>();
  for (const r of reps) for (const f of r.flags) byFlag.set(f, [...(byFlag.get(f) ?? []), r]);
  const out: Finding[] = [];
  for (const [id, hit] of byFlag) {
    const rule = catalog[id];
    if (!rule) continue;
    // A problem in most reps is worth more attention than a one-off
    const severity: Severity = rule.severity === "warn" && hit.length >= Math.max(2, Math.ceil(reps.length * 0.6)) && reps.length >= 3 ? "risk" : rule.severity;
    out.push({ id, severity, title: rule.title, detail: rule.detail(reps, hit), cue: rule.cue, reps: hit.map((r) => r.n) });
  }

  // Set-level: speed loss across the set
  const speeds = reps.map((r) => r.values.speed).filter((x): x is number => x !== null && x > 0);
  if (speeds.length >= 3) {
    const best = Math.max(...speeds);
    const last = speeds[speeds.length - 1];
    const loss = Math.round((100 * (best - last)) / best);
    if (loss >= 30) {
      out.push({
        id: "velocity_loss",
        severity: "info",
        title: `Kecepatan turun ${loss}% di akhir set`,
        detail: `Rep tercepat ${best} m/s, rep terakhir ${last} m/s. Biasanya artinya tersisa 0 sampai 2 rep lagi.`,
        cue: "Kalau tujuannya teknik atau volume, akhiri set sebelum kecepatan turun lebih dari 30%.",
        reps: [reps[reps.length - 1].n],
      });
    }
  }
  if (lift === "squat" && view === "side") {
    const d = reps.map((r) => r.values.depth).filter((x): x is number => x !== null);
    if (d.length >= 3 && Math.max(...d) - Math.min(...d) > 12) {
      out.push({
        id: "depth_inconsistent",
        severity: "info",
        title: "Kedalaman tidak konsisten",
        detail: `Kedalaman berbeda sampai ${Math.max(...d) - Math.min(...d)}° antar rep.`,
        cue: "Pakai patokan yang sama tiap rep, misalnya box atau bench rendah sebagai target sentuh.",
        reps: reps.map((r) => r.n),
      });
    }
  }

  const flagged = new Set(byFlag.keys());
  out.push(...positives(lift, view, reps, flagged));
  return out.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}

export { mean };
