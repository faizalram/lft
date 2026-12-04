"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { PlateSeed } from "@/lib/plate";

export type PlateChoice = { seed: PlateSeed; diameterCm: number };

/**
 * One frame of the video: the user taps the middle of the plate, then its rim.
 * That gives the tracker its starting point and the app its scale (a plate has a known size).
 */
export default function PlateMarker({ url, onDone }: { url: string; onDone: (choice: PlateChoice | null) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [dims, setDims] = useState<{ w: number; h: number; d: number } | null>(null);
  const [t, setT] = useState(0);
  const [center, setCenter] = useState<[number, number] | null>(null);
  const [r, setR] = useState<number | null>(null);
  const [size, setSize] = useState("45");
  const [custom, setCustom] = useState("");

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const ready = async () => {
      setDims({ w: v.videoWidth, h: v.videoHeight, d: v.duration });
      try {
        await v.play();
        v.pause();
      } catch {
        /* ignore */
      }
      const start = Math.min(0.5, (v.duration || 1) / 10);
      v.currentTime = start;
      setT(start);
    };
    if (v.readyState >= 2) ready();
    else v.addEventListener("loadeddata", ready, { once: true });
  }, [url]);

  const toVideo = (e: PointerEvent<SVGSVGElement>): [number, number] | null => {
    const el = svg.current;
    const m = el?.getScreenCTM();
    if (!el || !m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };

  const tap = (e: PointerEvent<SVGSVGElement>) => {
    const p = toVideo(e);
    if (!p) return;
    if (!center || r !== null) {
      setCenter(p);
      setR(null);
    } else {
      setR(Math.hypot(p[0] - center[0], p[1] - center[1]));
    }
  };

  const diameter = size === "custom" ? Number(custom) : Number(size);
  const valid = center && r !== null && r > 8 && diameter >= 15 && diameter <= 60;

  return (
    <div className="plate-marker">
      <p className="lead">
        {!center ? (
          <>
            <strong>1.</strong> Ketuk <strong>tengah</strong> plate di ujung bar yang menghadap kamera.
          </>
        ) : r !== null ? (
          <>Plate ditandai. Lingkaran kuning harus pas dengan tepi plate. Ketuk lagi untuk mengulang.</>
        ) : (
          <>
            <strong>2.</strong> Sekarang ketuk <strong>tepi luar</strong> plate yang sama.
          </>
        )}
      </p>
      <div className="replay-frame" style={dims ? { aspectRatio: `${dims.w} / ${dims.h}` } : undefined}>
        <video ref={video} src={url} playsInline muted preload="auto" />
        {dims && (
          <svg ref={svg} viewBox={`0 0 ${dims.w} ${dims.h}`} preserveAspectRatio="xMidYMid meet" onPointerUp={tap} role="img" aria-label="Ketuk plate">
            {center && (
              <>
                {r !== null && <circle cx={center[0]} cy={center[1]} r={r} className="plate-ring" />}
                <circle cx={center[0]} cy={center[1]} r={Math.max(4, dims.w / 120)} className="plate-dot" />
              </>
            )}
          </svg>
        )}
      </div>

      {dims && (
        <label className="scrub">
          <span className="small muted">Geser ke frame sebelum rep pertama, saat plate terlihat jelas</span>
          <input
            type="range"
            min={0}
            max={Math.max(0.1, dims.d - 0.05)}
            step={0.04}
            value={t}
            onChange={(e) => {
              const v = Number(e.target.value);
              setT(v);
              if (video.current) video.current.currentTime = v;
            }}
          />
        </label>
      )}

      <label className="field">
        Ukuran plate
        <select value={size} onChange={(e) => setSize(e.target.value)}>
          <option value="45">45 cm (plate 20 kg standar, bumper)</option>
          <option value="custom">Ukuran lain</option>
        </select>
      </label>
      {size === "custom" && (
        <label className="field">
          Diameter plate (cm)
          <input inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="mis. 35" />
        </label>
      )}

      <div className="actions">
        <button
          className="btn btn-primary"
          disabled={!valid}
          onClick={() => valid && onDone({ seed: { t: video.current?.currentTime ?? t, cx: center![0], cy: center![1], r: r! }, diameterCm: diameter })}
        >
          Lacak plate ini
        </button>
        <button className="btn btn-ghost" onClick={() => onDone(null)}>
          Lewati
        </button>
      </div>
      <p className="small muted">Tanpa plate, bar diperkirakan dari badan: kecepatan jadi perkiraan dan bar path tidak bisa diukur.</p>
    </div>
  );
}
