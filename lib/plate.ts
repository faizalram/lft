/**
 * Follows the weight plate (the end of the bar) through the video.
 * The user taps the plate centre and its rim once; from then on a template of the plate
 * is matched frame by frame (normalised cross-correlation) in a small search window.
 * Works on a downscaled grey image so the plate is about 48 px across.
 */

export interface Gray {
  data: Float32Array;
  w: number;
  h: number;
}

export interface PlateSeed {
  /** video time of the frame the user tapped on */
  t: number;
  /** centre and radius in video pixels */
  cx: number;
  cy: number;
  r: number;
}

export const WORK_RADIUS = 24;

export function workScale(seed: PlateSeed): number {
  return Math.min(1, WORK_RADIUS / seed.r);
}

/** Grey image of the current canvas contents */
export function toGray(ctx: CanvasRenderingContext2D, w: number, h: number): Gray {
  const img = ctx.getImageData(0, 0, w, h).data;
  const data = new Float32Array(w * h);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) data[i] = 0.299 * img[p] + 0.587 * img[p + 1] + 0.114 * img[p + 2];
  return { data, w, h };
}

export class PlateTracker {
  private readonly s: number;
  private readonly half: number;
  private readonly size: number;
  private tmpl: Float32Array;
  private orig: Float32Array;
  private running: Float32Array;
  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;
  private misses = 0;
  private started = false;
  lost = false;

  constructor(private readonly seed: PlateSeed) {
    this.s = workScale(seed);
    const rw = seed.r * this.s;
    this.half = Math.max(6, Math.round(rw * 0.8));
    this.size = this.half * 2 + 1;
    this.tmpl = new Float32Array(this.size * this.size);
    this.orig = new Float32Array(this.size * this.size);
    this.running = new Float32Array(this.size * this.size);
  }

  get scale() {
    return this.s;
  }

  private patch(g: Gray, cx: number, cy: number, out: Float32Array): boolean {
    const { half, size } = this;
    const x0 = Math.round(cx) - half;
    const y0 = Math.round(cy) - half;
    if (x0 < 0 || y0 < 0 || x0 + size > g.w || y0 + size > g.h) return false;
    for (let y = 0; y < size; y++) {
      const row = (y0 + y) * g.w + x0;
      for (let x = 0; x < size; x++) out[y * size + x] = g.data[row + x];
    }
    return true;
  }

  /** zero-mean template and its norm */
  private norm(t: Float32Array): number {
    let m = 0;
    for (let i = 0; i < t.length; i++) m += t[i];
    m /= t.length;
    let n = 0;
    for (let i = 0; i < t.length; i++) {
      t[i] -= m;
      n += t[i] * t[i];
    }
    return Math.sqrt(n) || 1;
  }

  private tn = 1;

  private ncc(g: Gray, x0: number, y0: number): number {
    const { size, tmpl } = this;
    let sum = 0;
    let sum2 = 0;
    let cross = 0;
    for (let y = 0; y < size; y++) {
      const row = (y0 + y) * g.w + x0;
      const trow = y * size;
      for (let x = 0; x < size; x++) {
        const v = g.data[row + x];
        sum += v;
        sum2 += v * v;
        cross += v * tmpl[trow + x];
      }
    }
    const n = size * size;
    const varP = sum2 - (sum * sum) / n;
    if (varP <= 1e-6) return -1;
    // template is zero-mean, so the patch mean drops out of the cross term
    return cross / (Math.sqrt(varP) * this.tn);
  }

  /**
   * Feed the next frame (grey, already at `scale`). Returns the plate centre in video pixels,
   * or null if the plate wasn't found in this frame.
   */
  update(g: Gray, t: number): [number, number] | null {
    if (this.lost) return null;
    if (!this.started) {
      if (t < this.seed.t - 1e-3) return null;
      this.x = this.seed.cx * this.s;
      this.y = this.seed.cy * this.s;
      if (!this.patch(g, this.x, this.y, this.tmpl)) {
        this.lost = true;
        return null;
      }
      this.tn = this.norm(this.tmpl);
      this.orig.set(this.tmpl);
      this.running.set(this.tmpl);
      this.started = true;
      return [this.seed.cx, this.seed.cy];
    }

    const { half, size } = this;
    const rw = this.seed.r * this.s;
    const reach = Math.round(rw * (this.misses ? 1.4 : 0.7));
    const px = this.x + this.vx;
    const py = this.y + this.vy;
    let best = -2;
    let bx = 0;
    let by = 0;
    const scores = new Map<number, number>();
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const cx = Math.round(px) + dx;
        const cy = Math.round(py) + dy;
        const x0 = cx - half;
        const y0 = cy - half;
        if (x0 < 0 || y0 < 0 || x0 + size > g.w || y0 + size > g.h) continue;
        const sc = this.ncc(g, x0, y0);
        scores.set(cy * 100000 + cx, sc);
        if (sc > best) {
          best = sc;
          bx = cx;
          by = cy;
        }
      }
    }

    if (best < 0.4) {
      this.misses++;
      if (this.misses > 4) this.lost = true;
      return null;
    }

    // Sub-pixel peak from neighbouring scores
    const at = (x: number, y: number) => scores.get(y * 100000 + x);
    const fit = (a?: number, b?: number, c?: number) => {
      if (a === undefined || b === undefined || c === undefined) return 0;
      const d = a - 2 * b + c;
      return d < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / d)) : 0;
    };
    const sx = bx + fit(at(bx - 1, by), best, at(bx + 1, by));
    const sy = by + fit(at(bx, by - 1), best, at(bx, by + 1));

    this.vx = 0.6 * (sx - this.x) + 0.4 * this.vx;
    this.vy = 0.6 * (sy - this.y) + 0.4 * this.vy;
    this.x = sx;
    this.y = sy;
    this.misses = 0;

    // Adapt to lighting and plate rotation, but stay anchored to the tapped plate so the centre doesn't creep
    if (best > 0.7) {
      const fresh = new Float32Array(this.size * this.size);
      if (this.patch(g, bx, by, fresh)) {
        const fn = this.norm(fresh);
        const on = Math.hypot(...this.orig) || 1;
        for (let i = 0; i < fresh.length; i++) this.running[i] = 0.8 * this.running[i] + 0.2 * (fresh[i] / fn) * on;
        for (let i = 0; i < fresh.length; i++) this.tmpl[i] = 0.6 * this.orig[i] + 0.4 * this.running[i];
        this.tn = this.norm(this.tmpl);
      }
    }
    return [sx / this.s, sy / this.s];
  }
}
