/**
 * Runs MediaPipe Pose on a video, entirely on the phone. Nothing is uploaded.
 * The video is sampled by seeking frame by frame, which gives the same result on every device.
 */
import type { PoseLandmarker } from "@mediapipe/tasks-vision";
import type { PoseFrame, Pt, Track } from "./analysis/types";
import { PlateTracker, toGray, type PlateSeed } from "./plate";

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task";

let landmarker: Promise<PoseLandmarker> | null = null;
let clock = 0;

export function loadPose(): Promise<PoseLandmarker> {
  if (!landmarker) {
    landmarker = (async () => {
      const { FilesetResolver, PoseLandmarker } = await import("@mediapipe/tasks-vision");
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe");
      const make = (delegate: "GPU" | "CPU") =>
        PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          runningMode: "VIDEO",
          numPoses: 2,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      try {
        return await make("GPU");
      } catch {
        return await make("CPU");
      }
    })();
    landmarker.catch(() => {
      landmarker = null;
    });
  }
  return landmarker;
}

export function openVideo(src: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.crossOrigin = "anonymous";
    const fail = () => reject(new Error("Video tidak bisa dibuka. Coba rekam ulang atau pilih video lain (MP4 atau MOV)."));
    v.addEventListener("error", fail, { once: true });
    v.addEventListener(
      "loadeddata",
      async () => {
        // iOS only paints frames to a canvas after the video has played once
        try {
          await v.play();
          v.pause();
        } catch {
          /* autoplay of muted video is allowed; ignore if not */
        }
        resolve(v);
      },
      { once: true },
    );
    v.src = src;
    v.load();
  });
}

export function seek(v: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      v.removeEventListener("seeked", done);
      resolve();
    };
    const timer = setTimeout(done, 3000);
    v.addEventListener("seeked", done);
    v.currentTime = t;
  });
}

export function sampleRate(duration: number): number {
  if (duration <= 30) return 15;
  if (duration <= 60) return 12;
  return 10;
}

export const MAX_SECONDS = 120;

export interface TrackOptions {
  plate?: { seed: PlateSeed; diameterCm: number } | null;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

type Raw = { x: number; y: number; visibility?: number }[];

function hip(lm: Raw): [number, number] {
  return [(lm[23].x + lm[24].x) / 2, (lm[23].y + lm[24].y) / 2];
}

function size(lm: Raw): number {
  const xs = lm.map((p) => p.x);
  const ys = lm.map((p) => p.y);
  return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
}

export async function trackVideo(v: HTMLVideoElement, opts: TrackOptions = {}): Promise<Track> {
  const pose = await loadPose();
  const vw = v.videoWidth;
  const vh = v.videoHeight;
  const duration = Math.min(v.duration, MAX_SECONDS);
  if (!Number.isFinite(duration) || duration <= 0 || !vw || !vh) {
    throw new Error("Durasi video tidak terbaca. Coba simpan ulang videonya lalu pilih lagi.");
  }
  const fps = sampleRate(duration);

  // Pose input: about 640 px on the long side
  const k = Math.min(1, 640 / Math.max(vw, vh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(vw * k);
  canvas.height = Math.round(vh * k);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

  // Brightness probe
  const probe = document.createElement("canvas");
  probe.width = 24;
  probe.height = 24;
  const pctx = probe.getContext("2d", { willReadFrequently: true })!;

  // Plate tracking image
  const tracker = opts.plate ? new PlateTracker(opts.plate.seed) : null;
  const gcanvas = document.createElement("canvas");
  let gctx: CanvasRenderingContext2D | null = null;
  if (tracker) {
    gcanvas.width = Math.max(8, Math.round(vw * tracker.scale));
    gcanvas.height = Math.max(8, Math.round(vh * tracker.scale));
    gctx = gcanvas.getContext("2d", { willReadFrequently: true })!;
    gctx.imageSmoothingQuality = "high";
  }

  const total = Math.floor(duration * fps) + 1;
  // MediaPipe smooths landmarks over time, so give it video time, kept increasing across videos
  const base = clock + 1000;
  const frames: PoseFrame[] = [];
  let prevHip: [number, number] | null = null;

  for (let i = 0; i < total; i++) {
    if (opts.signal?.aborted) throw new DOMException("Dibatalkan", "AbortError");
    const t = Math.min(i / fps, Math.max(0, v.duration - 0.02));
    await seek(v, t);

    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    pctx.drawImage(canvas, 0, 0, 24, 24);
    const px = pctx.getImageData(0, 0, 24, 24).data;
    let lum = 0;
    for (let p = 0; p < px.length; p += 4) lum += 0.299 * px[p] + 0.587 * px[p + 1] + 0.114 * px[p + 2];
    lum /= px.length / 4;

    clock = Math.max(clock + 1, base + Math.round(t * 1000));
    const res = pose.detectForVideo(canvas, clock);
    let lm: Pt[] | null = null;
    if (res.landmarks.length) {
      // With a second person in the background, stay with the lifter we were following
      let pick = 0;
      if (res.landmarks.length > 1) {
        const scored = res.landmarks.map((l, j) => {
          const h = hip(l);
          return { j, d: prevHip ? Math.hypot(h[0] - prevHip[0], h[1] - prevHip[1]) : -size(l) };
        });
        scored.sort((a, b) => a.d - b.d);
        pick = scored[0].j;
      }
      const l = res.landmarks[pick];
      prevHip = hip(l);
      lm = l.map((p) => [p.x * vw, p.y * vh, p.visibility ?? 0] as Pt);
    }

    let bar: [number, number] | null = null;
    if (tracker && gctx) {
      gctx.drawImage(v, 0, 0, gcanvas.width, gcanvas.height);
      bar = tracker.update(toGray(gctx, gcanvas.width, gcanvas.height), t);
    }

    frames.push({ t, lm, bar, lum });
    opts.onProgress?.(i + 1, total);
  }

  return {
    w: vw,
    h: vh,
    fps,
    frames,
    plate: opts.plate ? { r: opts.plate.seed.r, diameterCm: opts.plate.diameterCm } : null,
  };
}

/** JPEG stills at the given times, about 640 px on the long side, base64 without the data: prefix */
export async function grabFrames(v: HTMLVideoElement, times: number[]): Promise<string[]> {
  const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(v.videoWidth * k);
  c.height = Math.round(v.videoHeight * k);
  const ctx = c.getContext("2d")!;
  const out: string[] = [];
  for (const t of times) {
    await seek(v, Math.max(0, Math.min(t, v.duration - 0.02)));
    ctx.drawImage(v, 0, 0, c.width, c.height);
    out.push(c.toDataURL("image/jpeg", 0.8).split(",")[1]);
  }
  return out;
}

/** Skeleton lines worth drawing (MediaPipe pose indices) */
export const BONES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31],
  [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
];
