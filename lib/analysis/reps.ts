/**
 * Finds reps in the bar height signal.
 * Squat and bench start at the top (rest high), deadlift starts on the floor (rest low).
 * Every rep is an excursion away from the rest height and back.
 */
import { percentile } from "./math";

export interface RepIdx {
  /** movement starts (squat/bench: descent begins, deadlift: bar breaks the floor) */
  start: number;
  /** squat/bench: bottom, deadlift: lockout */
  turn: number;
  /** squat/bench: back at lockout, deadlift: bar back down */
  end: number;
}

const ENTER = 0.6;
const LEAVE = 0.3;

export function detectReps(h: number[], v: number[], restHigh: boolean, fps: number, minRangeCm: number): RepIdx[] {
  const lo = percentile(h, 0.03);
  const hi = percentile(h, 0.97);
  const range = hi - lo;
  if (!(range >= minRangeCm)) return [];

  // a: how far the bar is from its rest height, 0 = at rest, 1 = far end
  const a = h.map((x) => (restHigh ? (hi - x) / range : (x - lo) / range));
  const n = a.length;

  // Raw excursions: a rises above ENTER, later falls below LEAVE
  const raw: [number, number][] = [];
  let i = 0;
  while (i < n) {
    while (i < n && a[i] < ENTER) i++;
    if (i >= n) break;
    const enter = i;
    while (i < n && a[i] > LEAVE) i++;
    raw.push([enter, Math.min(i, n - 1)]);
  }

  const reps: RepIdx[] = [];
  let prevEnd = 0;
  raw.forEach(([enter, leave], k) => {
    const nextEnter = k + 1 < raw.length ? raw[k + 1][0] : n - 1;
    // Far point of the excursion
    let far = enter;
    for (let x = enter; x <= leave; x++) if (a[x] > a[far]) far = x;

    // Start: last moment near rest before the far point
    let minBefore = Infinity;
    for (let x = prevEnd; x <= far; x++) minBefore = Math.min(minBefore, a[x]);
    let start = far;
    while (start > prevEnd && a[start - 1] > minBefore + 0.03) start--;
    start = Math.max(prevEnd, start - 1);

    // End: first moment back near rest after the far point
    let minAfter = Infinity;
    for (let x = far; x <= nextEnter; x++) minAfter = Math.min(minAfter, a[x]);
    let end = far;
    while (end < nextEnter && a[end] > minAfter + 0.03) end++;

    let turn = far;
    if (!restHigh) {
      // Deadlift: lockout is when the bar first gets close to its top, not the last wobble
      let first = enter;
      while (first < far && a[first] < a[far] - 0.03) first++;
      turn = first;
      // Floor break: sustained upward speed, stepped back to where it started moving
      const need = Math.max(2, Math.round(0.17 * fps));
      let brk = -1;
      for (let x = Math.max(prevEnd, start - Math.round(fps)); x < turn; x++) {
        let sustained = true;
        for (let y = x; y < x + need && y < turn; y++) if (v[y] <= 0.15) sustained = false;
        if (sustained) {
          brk = x;
          break;
        }
      }
      if (brk >= 0) {
        while (brk > prevEnd && v[brk - 1] > 0.05) brk--;
        start = brk;
      }
      // Lowering ends at the floor or near it
      let down = turn;
      while (down < nextEnter && a[down] > 0.15) down++;
      end = down;
    }

    if (restHigh) {
      // squat/bench: the rep only counts once the bar is back near the top
      if (end > start + 2 && turn > start && turn < end && a[end] < 0.4) reps.push({ start, turn, end });
    } else if (turn > start && turn < n - 1) {
      reps.push({ start, turn, end: Math.min(n - 1, Math.max(end, turn + 1)) });
    }
    prevEnd = Math.max(prevEnd, end);
  });

  return reps;
}
