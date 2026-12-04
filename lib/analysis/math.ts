/** Small numeric helpers for evenly sampled signals. */

export type Series = (number | null)[];

export const deg = (rad: number) => (rad * 180) / Math.PI;

export function percentile(values: number[], p: number): number {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const i = (v.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return v[lo] + (v[hi] - v[lo]) * (i - lo);
}

export const median = (values: number[]) => percentile(values, 0.5);

export function mean(values: number[]): number {
  const v = values.filter(Number.isFinite);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
}

/** Fills null gaps by straight lines; ends are held at the nearest value. */
export function fillGaps(a: Series): number[] {
  const out = new Array<number>(a.length).fill(NaN);
  let last = -1;
  for (let i = 0; i < a.length; i++) {
    const v = a[i];
    if (v === null || !Number.isFinite(v)) continue;
    out[i] = v;
    if (last === -1) {
      for (let j = 0; j < i; j++) out[j] = v;
    } else if (i - last > 1) {
      const from = out[last];
      for (let j = last + 1; j < i; j++) out[j] = from + ((v - from) * (j - last)) / (i - last);
    }
    last = i;
  }
  if (last >= 0) for (let j = last + 1; j < a.length; j++) out[j] = out[last];
  return out;
}

/** Gaussian smoothing, sigma in samples. Edges use a renormalised kernel. */
export function smooth(a: number[], sigma: number): number[] {
  if (sigma <= 0) return a.slice();
  const r = Math.ceil(sigma * 3);
  const k: number[] = [];
  for (let i = -r; i <= r; i++) k.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  return a.map((_, i) => {
    let s = 0;
    let w = 0;
    for (let j = -r; j <= r; j++) {
      const v = a[i + j];
      if (v === undefined || !Number.isFinite(v)) continue;
      s += v * k[j + r];
      w += k[j + r];
    }
    return w ? s / w : NaN;
  });
}

/** Central difference derivative per second. */
export function derivative(a: number[], dt: number): number[] {
  const n = a.length;
  return a.map((_, i) => {
    if (n < 2) return 0;
    if (i === 0) return (a[1] - a[0]) / dt;
    if (i === n - 1) return (a[n - 1] - a[n - 2]) / dt;
    return (a[i + 1] - a[i - 1]) / (2 * dt);
  });
}

/** Angle at b formed by a-b-c, degrees 0..180. */
export function angleAt(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  const v1x = ax - bx;
  const v1y = ay - by;
  const v2x = cx - bx;
  const v2y = cy - by;
  const d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (!d) return NaN;
  return deg(Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / d))));
}

export function argMax(a: number[], from: number, to: number): number {
  let best = from;
  for (let i = from; i <= to; i++) if (a[i] > a[best]) best = i;
  return best;
}

export function argMin(a: number[], from: number, to: number): number {
  let best = from;
  for (let i = from; i <= to; i++) if (a[i] < a[best]) best = i;
  return best;
}

export function slice(a: number[], from: number, to: number): number[] {
  return a.slice(Math.max(0, from), Math.min(a.length, to + 1));
}

export const round = (v: number | null | undefined, digits = 0): number | null =>
  v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 10 ** digits) / 10 ** digits;
