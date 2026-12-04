"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { Analysis, Lift } from "@/lib/analysis/types";

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function niceTicks(min: number, max: number, count: number): number[] {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

const PAD = { l: 40, r: 10, t: 26, b: 16 };
const PANEL_H = 118;
const AXIS_H = 24;

/**
 * Bar height and bar speed over the set, as two panels sharing one time axis
 * (two measures with different units get their own panel, never a second y-axis).
 * Lifting phases are shaded; tap or drag to read values and jump the video there.
 */
export function SetChart({ analysis, onSeek, cursor }: { analysis: Analysis; onSeek?: (t: number) => void; cursor?: number | null }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const { t, height, speed } = analysis.series;
  if (t.length < 2) return null;

  const t0 = t[0];
  const t1 = t[t.length - 1];
  const w = Math.max(width, 280);
  const plotW = w - PAD.l - PAD.r;
  const x = (v: number) => PAD.l + ((v - t0) / (t1 - t0 || 1)) * plotW;

  const panels = [
    { key: "h", label: "Tinggi bar (cm)", data: height, min: 0, max: Math.max(...height) * 1.05, digits: 0 },
    {
      key: "v",
      label: "Kecepatan bar (m/s, naik = positif)",
      data: speed,
      min: Math.min(-0.2, Math.min(...speed)),
      max: Math.max(0.2, Math.max(...speed)),
      digits: 2,
    },
  ];
  const totalH = panels.length * (PANEL_H + PAD.t + PAD.b) + AXIS_H;

  const concentric = analysis.reps.map((r) => (analysis.lift === "deadlift" ? [r.start, r.turn] : [r.turn, r.end]));

  const index = hover ?? (cursor != null && cursor >= t0 && cursor <= t1 ? cursor : null);
  const hi = index === null ? -1 : Math.max(0, Math.min(t.length - 1, Math.round(((index - t0) / (t1 - t0)) * (t.length - 1))));

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * w;
    const tv = t0 + ((px - PAD.l) / plotW) * (t1 - t0);
    setHover(Math.max(t0, Math.min(t1, tv)));
  };

  return (
    <div className="chart" ref={box}>
      {width > 0 && (
        <svg
          width={w}
          height={totalH}
          viewBox={`0 0 ${w} ${totalH}`}
          role="img"
          aria-label="Grafik tinggi dan kecepatan bar sepanjang set"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
          onPointerUp={() => hover !== null && onSeek?.(hover)}
          style={{ touchAction: "pan-y" }}
        >
          {panels.map((p, pi) => {
            const top = pi * (PANEL_H + PAD.t + PAD.b) + PAD.t;
            const y = (v: number) => top + PANEL_H - ((v - p.min) / (p.max - p.min || 1)) * PANEL_H;
            const ticks = niceTicks(p.min, p.max, 3);
            const d = p.data.map((v, i) => `${i ? "L" : "M"}${x(t[i]).toFixed(1)},${y(v).toFixed(1)}`).join("");
            return (
              <g key={p.key}>
                <text className="chart-title" x={PAD.l} y={top - 8}>
                  {p.label}
                </text>
                {concentric.map(([a, b], i) => (
                  <rect key={i} className="chart-band" x={x(a)} y={top} width={Math.max(1, x(b) - x(a))} height={PANEL_H} />
                ))}
                {ticks.map((v) => (
                  <g key={v}>
                    <line className={v === 0 && p.key === "v" ? "chart-zero" : "chart-grid"} x1={PAD.l} x2={w - PAD.r} y1={y(v)} y2={y(v)} />
                    <text className="chart-tick" x={PAD.l - 6} y={y(v) + 4} textAnchor="end">
                      {p.digits ? v.toFixed(1) : v}
                    </text>
                  </g>
                ))}
                <path className="chart-line" d={d} />
                {hi >= 0 && <circle className="chart-dot" cx={x(t[hi])} cy={y(p.data[hi])} r={4} />}
              </g>
            );
          })}

          {/* rep numbers at the start of each lifting phase */}
          {concentric.map(([a], i) => (
            <text key={i} className="chart-rep" x={x(a) + 3} y={PAD.t + 12}>
              {i + 1}
            </text>
          ))}

          {/* time axis */}
          {niceTicks(0, t1 - t0, 5).map((v) => (
            <text key={v} className="chart-tick" x={x(t0 + v)} y={totalH - 6} textAnchor="middle">
              {v}s
            </text>
          ))}

          {hi >= 0 && <line className="chart-cross" x1={x(t[hi])} x2={x(t[hi])} y1={PAD.t} y2={totalH - AXIS_H} />}
        </svg>
      )}
      <p className="chart-read" aria-live="polite">
        {hi >= 0 ? (
          <>
            <strong>{(t[hi] - t0).toFixed(1)} s</strong> · tinggi {height[hi].toFixed(0)} cm · kecepatan {speed[hi].toFixed(2)} m/s
            {onSeek ? " · lepas untuk lompat ke video" : ""}
          </>
        ) : (
          <>Area berwarna = fase mengangkat tiap rep. Sentuh grafik untuk membaca angka.</>
        )}
      </p>
    </div>
  );
}

/** Mean lifting speed per session for one lift, oldest to newest */
export function TrendChart({ points, lift }: { points: { date: string; speed: number; load: number | null; reps: number }[]; lift: Lift }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) return null;
  const w = Math.max(width, 280);
  const h = 150;
  const pad = { l: 40, r: 12, t: 12, b: 24 };
  const vals = points.map((p) => p.speed);
  const min = Math.max(0, Math.min(...vals) - 0.05);
  const max = Math.max(...vals) + 0.05;
  const x = (i: number) => pad.l + (i / (points.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min || 1)) * (h - pad.t - pad.b);
  const ticks = niceTicks(min, max, 3);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.speed).toFixed(1)}`).join("");
  const sel = hover ?? points.length - 1;
  const fmt = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short" });

  return (
    <div className="chart" ref={box}>
      {width > 0 && (
        <svg
          width={w}
          height={h}
          viewBox={`0 0 ${w} ${h}`}
          role="img"
          aria-label={`Kecepatan naik rata-rata ${lift} per sesi`}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * w;
            const i = Math.round(((px - pad.l) / (w - pad.l - pad.r)) * (points.length - 1));
            setHover(Math.max(0, Math.min(points.length - 1, i)));
          }}
          onPointerLeave={() => setHover(null)}
          style={{ touchAction: "pan-y" }}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line className="chart-grid" x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} />
              <text className="chart-tick" x={pad.l - 6} y={y(v) + 4} textAnchor="end">
                {v.toFixed(2)}
              </text>
            </g>
          ))}
          <path className="chart-line" d={d} />
          {points.map((p, i) => (
            <circle key={i} className={i === sel ? "chart-dot" : "chart-pt"} cx={x(i)} cy={y(p.speed)} r={i === sel ? 5 : 3.5} />
          ))}
          <text className="chart-tick" x={pad.l} y={h - 6}>
            {fmt(points[0].date)}
          </text>
          <text className="chart-tick" x={w - pad.r} y={h - 6} textAnchor="end">
            {fmt(points[points.length - 1].date)}
          </text>
        </svg>
      )}
      <p className="chart-read">
        <strong>{fmt(points[sel].date)}</strong> · {points[sel].speed.toFixed(2)} m/s
        {points[sel].load ? ` · ${points[sel].load} kg × ${points[sel].reps}` : ` · ${points[sel].reps} rep`}
      </p>
    </div>
  );
}
