/**
 * Turns raw per-frame landmarks into clean, smoothed signals for one lifter:
 * picks the stretch of video where the lifter is actually in frame, the side
 * facing the camera, the scale (plate or body height) and the bar signal.
 */
import { derivative, fillGaps, median, percentile, smooth, type Series } from "./math";
import type { Lift, PoseFrame, Track, View } from "./types";

export const LM = {
  nose: 0,
  lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16,
  lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28,
  lHeel: 29, rHeel: 30, lToe: 31, rToe: 32,
} as const;

type Name = keyof typeof LM;
const SIDE_JOINTS = ["Sh", "El", "Wr", "Hip", "Kn", "An", "Heel", "Toe"] as const;
export type Joint = "sh" | "el" | "wr" | "hip" | "kn" | "an" | "heel" | "toe";

export interface XY {
  x: number[];
  y: number[];
  vis: number[];
}

export interface Body {
  view: View;
  /** index into track.frames of the first sample in the window */
  first: number;
  t: number[];
  dt: number;
  /** near side, for side view */
  side: "left" | "right";
  /** side view: +1 when the lifter faces image-right (bench: head is to the right) */
  facing: 1 | -1;
  /** near-side joints (side view) */
  j: Record<Joint, XY>;
  /** both sides, for front view */
  all: Record<Name, XY>;
  bar: { x: number[]; y: number[] };
  barFromPlate: boolean;
  /** what stands in for the bar: plate tracker or a body landmark */
  barSource: "plate" | "wrist" | "shoulder" | "elbow";
  /** false when the stand-in only follows the bar up and down, not forward and back */
  barXValid: boolean;
  cmPerPxBar: number;
  cmPerPxBody: number;
  torsoPx: number;
  /** bar height in cm above its lowest point in the window (up positive) */
  h: number[];
  /** vertical bar speed m/s, up positive */
  v: number[];
  trackedPct: number;
  notes: string[];
}

const DARK = 22;

function frameOk(f: PoseFrame, w: number, h: number): boolean {
  if (!f.lm) return false;
  if (f.lum !== undefined && f.lum < DARK) return false;
  const lm = f.lm;
  if (Math.max(lm[11][2], lm[12][2]) < 0.5 || Math.max(lm[23][2], lm[24][2]) < 0.5) return false;
  const pts = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].map((i) => lm[i]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  return diag > 0.2 * Math.min(w, h);
}

function hipMid(f: PoseFrame): [number, number] {
  const lm = f.lm!;
  return [(lm[23][0] + lm[24][0]) / 2, (lm[23][1] + lm[24][1]) / 2];
}

function torsoLen(f: PoseFrame): number {
  const lm = f.lm!;
  return Math.hypot((lm[11][0] + lm[12][0]) / 2 - (lm[23][0] + lm[24][0]) / 2, (lm[11][1] + lm[12][1]) / 2 - (lm[23][1] + lm[24][1]) / 2);
}

/**
 * The longest stretch of usable frames, allowing short dropouts (up to 0.5 s).
 * A sudden jump of the hips (tracker grabbed something else) also ends a stretch.
 */
function findWindow(track: Track): [number, number, number] | null {
  const { frames, w, h, fps } = track;
  const maxGap = Math.max(1, Math.round(0.5 * fps));
  let best: [number, number, number] | null = null;
  let start = -1;
  let last = -1;
  let count = 0;
  const close = () => {
    if (start >= 0 && (!best || count > best[2])) best = [start, last, count];
  };
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (!frameOk(f, w, h)) continue;
    let jump = false;
    if (last >= 0) {
      const [ax, ay] = hipMid(frames[last]);
      const [bx, by] = hipMid(f);
      const torso = Math.max(torsoLen(frames[last]), 1);
      jump = Math.hypot(bx - ax, by - ay) > 0.6 * torso * (i - last);
    }
    if (start < 0 || i - last > maxGap || jump) {
      close();
      start = i;
      count = 0;
    }
    last = i;
    count++;
  }
  close();
  return best;
}

export function buildBody(track: Track, lift: Lift, view: View, heightCm: number): Body | string {
  const win = findWindow(track);
  const minFrames = Math.round(1.5 * track.fps);
  if (!win || win[2] < minFrames) {
    return "Badan tidak terlihat jelas di video. Pastikan seluruh badan masuk frame dan cahaya cukup.";
  }
  const [a, b, count] = win;
  const frames = track.frames.slice(a, b + 1);
  const ok = frames.map((f) => frameOk(f, track.w, track.h));
  const dt = 1 / track.fps;
  const sigma = Math.max(0.6, 0.07 * track.fps);

  const series = (i: number): XY => {
    const xs: Series = [];
    const ys: Series = [];
    const vis: number[] = [];
    frames.forEach((f, k) => {
      const p = ok[k] && f.lm ? f.lm[i] : null;
      xs.push(p ? p[0] : null);
      ys.push(p ? p[1] : null);
      vis.push(p ? p[2] : 0);
    });
    return { x: smooth(fillGaps(xs), sigma), y: smooth(fillGaps(ys), sigma), vis };
  };

  const all = Object.fromEntries((Object.keys(LM) as Name[]).map((n) => [n, series(LM[n])])) as Record<Name, XY>;

  const visScore = (p: "l" | "r") =>
    ["Sh", "El", "Wr", "Hip", "Kn", "An"].reduce((s, jn) => s + all[`${p}${jn}` as Name].vis.reduce((x, y) => x + y, 0), 0);
  const side = visScore("l") >= visScore("r") ? "left" : "right";
  const p = side === "left" ? "l" : "r";
  const j = Object.fromEntries(SIDE_JOINTS.map((jn) => [jn.charAt(0).toLowerCase() + jn.slice(1), all[`${p}${jn}` as Name]])) as Record<Joint, XY>;

  // Facing direction (side view)
  let facing: 1 | -1;
  if (lift === "bench") {
    facing = median(j.sh.x.map((x, i) => x - j.hip.x[i])) >= 0 ? 1 : -1;
  } else {
    const toe = median(j.toe.x.map((x, i) => x - j.heel.x[i]));
    const nose = median(all.nose.x.map((x, i) => x - j.hip.x[i]));
    facing = (Math.abs(toe) > 3 ? toe : nose) >= 0 ? 1 : -1;
  }

  // Scale from body height: shoulder-to-hip joint distance is about 0.288 x standing height
  const torsoSeries =
    view === "side"
      ? j.sh.x.map((x, i) => Math.hypot(x - j.hip.x[i], j.sh.y[i] - j.hip.y[i]))
      : all.lSh.x.map((_, i) =>
          Math.hypot(
            (all.lSh.x[i] + all.rSh.x[i]) / 2 - (all.lHip.x[i] + all.rHip.x[i]) / 2,
            (all.lSh.y[i] + all.rSh.y[i]) / 2 - (all.lHip.y[i] + all.rHip.y[i]) / 2,
          ),
        );
  const torsoPx = percentile(torsoSeries, 0.9);
  const cmPerPxBody = (0.288 * heightCm) / torsoPx;

  const notes: string[] = [];

  // Bar signal: tracked plate if the user marked it and it held for most of the window
  const plateHits = frames.filter((f) => f.bar).length;
  const usePlate = !!track.plate && plateHits >= 0.6 * frames.length;
  let barX: number[];
  let barY: number[];
  let barSource: Body["barSource"];
  if (usePlate) {
    barX = smooth(fillGaps(frames.map((f) => (f.bar ? f.bar[0] : null))), sigma);
    barY = smooth(fillGaps(frames.map((f) => (f.bar ? f.bar[1] : null))), sigma);
    barSource = "plate";
  } else {
    if (track.plate) notes.push("Plate hilang dari pelacakan di sebagian video, jadi bar diperkirakan dari posisi badan.");
    const mid = (l: XY, r: XY) => ({ x: l.x.map((x, i) => (x + r.x[i]) / 2), y: l.y.map((y, i) => (y + r.y[i]) / 2) });
    // Hands behind the plate are guessed by the tracker and drift badly, so only trust them when clearly visible.
    // Otherwise use a joint that moves with the bar: shoulders in a deadlift (arms hang straight),
    // elbows in a bench (forearms stay roughly vertical).
    const wristVis = view === "side" ? percentile(j.wr.vis, 0.25) : percentile(all.lWr.vis.map((v, i) => Math.min(v, all.rWr.vis[i])), 0.25);
    if (lift === "squat") {
      const src = view === "side" ? j.sh : mid(all.lSh, all.rSh);
      barX = src.x;
      barY = src.y;
      barSource = "shoulder";
    } else if (wristVis >= 0.5) {
      const src = view === "side" ? j.wr : mid(all.lWr, all.rWr);
      barX = src.x;
      barY = src.y;
      barSource = "wrist";
    } else {
      const src = lift === "deadlift" ? (view === "side" ? j.sh : mid(all.lSh, all.rSh)) : view === "side" ? j.el : mid(all.lEl, all.rEl);
      barX = src.x;
      barY = src.y;
      barSource = lift === "deadlift" ? "shoulder" : "elbow";
    }
  }
  const cmPerPxBar = usePlate ? track.plate!.diameterCm / (2 * track.plate!.r) : cmPerPxBody;
  if (!usePlate && view === "side") {
    notes.push(
      barSource === "shoulder" && lift === "deadlift"
        ? `Plate tidak ditandai, jadi gerak bar diikuti dari bahu dan skalanya dari tinggi badan ${heightCm} cm. Bar path tidak bisa diukur. Tandai plate untuk hasil lengkap.`
        : barSource === "elbow"
          ? `Plate tidak ditandai dan tangan tertutup, jadi gerak bar diikuti dari siku. Titik sentuh dan bar path tidak bisa diukur. Tandai plate untuk hasil lengkap.`
          : `Kecepatan dan jarak bar dihitung dari tinggi badan ${heightCm} cm, jadi angkanya perkiraan. Tandai plate untuk hasil lebih tepat.`,
    );
  }

  const lowest = Math.max(...barY);
  const h = barY.map((y) => (lowest - y) * cmPerPxBar);
  const v = smooth(derivative(h, dt), sigma).map((x) => x / 100);

  // Camera angle sanity check
  const shoulderSpread = median(all.lSh.x.map((x, i) => Math.abs(x - all.rSh.x[i]))) / torsoPx;
  if (view === "side" && lift !== "bench" && shoulderSpread > 0.55) {
    notes.push("Kamera sepertinya tidak tepat dari samping. Sudut miring membuat bar path dan sudut badan kurang akurat.");
  }
  if (view === "front" && lift !== "bench" && shoulderSpread < 0.35) {
    notes.push("Video ini sepertinya diambil dari samping, bukan dari depan. Pilih tampak samping untuk analisis yang lebih lengkap.");
  }

  const trackedPct = Math.round((100 * count) / frames.length);
  if (trackedPct < 75) notes.push("Badan sering tertutup atau keluar frame, jadi sebagian gerakan diperkirakan.");

  return {
    view,
    first: a,
    t: frames.map((f) => f.t),
    dt,
    side,
    facing,
    j,
    all,
    bar: { x: barX, y: barY },
    barFromPlate: usePlate,
    barSource,
    barXValid: barSource === "plate" || barSource === "wrist" || (lift === "squat" && view === "side"),
    cmPerPxBar,
    cmPerPxBody,
    torsoPx,
    h,
    v,
    trackedPct,
    notes,
  };
}

/** Back angle from horizontal: 0 = flat, 90 = upright, above 90 = leaning back. */
export function backAngle(b: Body, i: number): number {
  const dx = b.facing * (b.j.sh.x[i] - b.j.hip.x[i]);
  const dy = b.j.hip.y[i] - b.j.sh.y[i];
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}
