"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Analysis, Track } from "@/lib/analysis/types";
import { BONES } from "@/lib/pose";

export interface ReplayHandle {
  seek: (t: number) => void;
}

/**
 * The lifter's own video (still only on the phone) with the tracked skeleton and the bar path drawn on top.
 */
const Replay = forwardRef<ReplayHandle, { url: string; track: Track; analysis: Analysis; onTime?: (t: number) => void }>(
  function Replay({ url, track, analysis, onTime }, ref) {
    const video = useRef<HTMLVideoElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const [slow, setSlow] = useState(false);
    const [overlay, setOverlay] = useState(true);
    const onTimeRef = useRef(onTime);
    onTimeRef.current = onTime;
    const lastTick = useRef(-1);
    const touched = useRef(false);

    useImperativeHandle(ref, () => ({
      seek(t: number) {
        const v = video.current;
        if (!v) return;
        v.currentTime = Math.max(0, t);
        v.scrollIntoView({ behavior: "smooth", block: "center" });
      },
    }));

    useEffect(() => {
      const v = video.current;
      const c = canvas.current;
      if (!v || !c) return;
      const ctx = c.getContext("2d")!;
      let raf = 0;

      const draw = () => {
        const rect = c.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (c.width !== Math.round(rect.width * dpr)) {
          c.width = Math.round(rect.width * dpr);
          c.height = Math.round(rect.height * dpr);
        }
        ctx.clearRect(0, 0, c.width, c.height);
        const t = v.currentTime;
        const tick = Math.round(t * 10);
        if (touched.current && tick !== lastTick.current) {
          lastTick.current = tick;
          onTimeRef.current?.(t);
        }
        if (!overlay) return;
        const k = c.width / track.w;
        const i = Math.max(0, Math.min(track.frames.length - 1, Math.round(t * track.fps)));
        const f = track.frames[i];
        const lw = Math.max(2, 2.5 * dpr);

        // Bar path of the current rep (plate tracking only)
        const rep = analysis.reps.find((r) => t >= r.start - 0.5 && t <= r.end + 0.5);
        if (rep) {
          const from = Math.round(rep.start * track.fps);
          ctx.beginPath();
          let started = false;
          for (let j = from; j <= i; j++) {
            const b = track.frames[j]?.bar;
            if (!b) continue;
            if (!started) ctx.moveTo(b[0] * k, b[1] * k);
            else ctx.lineTo(b[0] * k, b[1] * k);
            started = true;
          }
          ctx.strokeStyle = "#ffcf33";
          ctx.lineWidth = lw * 1.2;
          ctx.stroke();
        }
        if (f.bar) {
          ctx.beginPath();
          ctx.arc(f.bar[0] * k, f.bar[1] * k, 5 * dpr, 0, Math.PI * 2);
          ctx.fillStyle = "#ffcf33";
          ctx.fill();
        }

        if (f.lm) {
          ctx.lineCap = "round";
          for (const [a, b] of BONES) {
            const p = f.lm[a];
            const q = f.lm[b];
            if (p[2] < 0.3 || q[2] < 0.3) continue;
            ctx.beginPath();
            ctx.moveTo(p[0] * k, p[1] * k);
            ctx.lineTo(q[0] * k, q[1] * k);
            ctx.strokeStyle = "rgba(0,0,0,0.55)";
            ctx.lineWidth = lw + 2 * dpr;
            ctx.stroke();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = lw;
            ctx.stroke();
          }
          for (const j of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
            const p = f.lm[j];
            if (p[2] < 0.3) continue;
            ctx.beginPath();
            ctx.arc(p[0] * k, p[1] * k, 3.2 * dpr, 0, Math.PI * 2);
            ctx.fillStyle = "#ff5a36";
            ctx.fill();
          }
        }

        // HUD: rep and live bar speed
        if (rep) {
          const si = analysis.series.t.findIndex((x) => x >= t);
          const sp = si >= 0 ? analysis.series.speed[si] : null;
          const label = `Rep ${rep.n}${sp !== null ? `  ${sp >= 0 ? "↑" : "↓"} ${Math.abs(sp).toFixed(2)} m/s` : ""}`;
          ctx.font = `600 ${14 * dpr}px system-ui, sans-serif`;
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = "rgba(0,0,0,0.6)";
          ctx.fillRect(8 * dpr, 8 * dpr, tw + 16 * dpr, 26 * dpr);
          ctx.fillStyle = "#fff";
          ctx.fillText(label, 16 * dpr, 26 * dpr);
        }
      };

      const loop = () => {
        draw();
        if (!v.paused && !v.ended) raf = requestAnimationFrame(loop);
      };
      const touch = () => {
        touched.current = true;
      };
      v.addEventListener("play", touch);
      v.addEventListener("seeking", touch);
      const kick = () => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(loop);
      };
      v.addEventListener("play", kick);
      v.addEventListener("seeked", kick);
      v.addEventListener("loadeddata", kick);
      v.addEventListener("timeupdate", kick);
      window.addEventListener("resize", kick);
      kick();
      return () => {
        cancelAnimationFrame(raf);
        v.removeEventListener("play", touch);
        v.removeEventListener("seeking", touch);
        v.removeEventListener("play", kick);
        v.removeEventListener("seeked", kick);
        v.removeEventListener("loadeddata", kick);
        v.removeEventListener("timeupdate", kick);
        window.removeEventListener("resize", kick);
      };
    }, [track, analysis, overlay]);

    useEffect(() => {
      if (video.current) video.current.playbackRate = slow ? 0.5 : 1;
    }, [slow]);

    return (
      <div className="replay">
        <div className="replay-frame" style={{ aspectRatio: `${track.w} / ${track.h}` }}>
          <video ref={video} src={url} playsInline muted controls preload="auto" />
          <canvas ref={canvas} aria-hidden="true" />
        </div>
        <div className="chips">
          {analysis.reps.map((r) => (
            <button
              key={r.n}
              className="chip"
              onClick={() => {
                const v = video.current;
                if (!v) return;
                v.currentTime = Math.max(0, r.start - 0.4);
                v.play().catch(() => {});
              }}
            >
              Rep {r.n}
            </button>
          ))}
          <button className={slow ? "chip on" : "chip"} aria-pressed={slow} onClick={() => setSlow((s) => !s)}>
            0.5×
          </button>
          <button className={overlay ? "chip on" : "chip"} aria-pressed={overlay} onClick={() => setOverlay((s) => !s)}>
            Garis
          </button>
        </div>
      </div>
    );
  },
);

export default Replay;
