export type Lift = "squat" | "bench" | "deadlift";
export type View = "side" | "front";

/** One MediaPipe landmark in video pixels: x, y, visibility (0..1) */
export type Pt = [number, number, number];

export interface PoseFrame {
  /** seconds from the start of the video */
  t: number;
  /** 33 landmarks in video pixels, or null when no person was found */
  lm: Pt[] | null;
  /** plate centre in video pixels from the plate tracker, if the user marked the plate */
  bar?: [number, number] | null;
  /** mean brightness 0..255 (end cards and black frames are dark) */
  lum?: number;
}

export interface Track {
  w: number;
  h: number;
  /** analysis sample rate */
  fps: number;
  frames: PoseFrame[];
  /** plate radius in video pixels and its real diameter, when the user marked the plate */
  plate?: { r: number; diameterCm: number } | null;
}

export type Severity = "good" | "info" | "warn" | "risk";

export interface Finding {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  cue: string;
  /** rep numbers (1-based) where it happened */
  reps: number[];
}

export interface Column {
  key: string;
  label: string;
  unit: string;
  digits: number;
}

export interface Rep {
  n: number;
  /** seconds, video time */
  start: number;
  turn: number;
  end: number;
  values: Record<string, number | null>;
  flags: string[];
}

export interface Stat {
  key: string;
  label: string;
  value: string;
  note?: string;
}

export interface Analysis {
  lift: Lift;
  view: View;
  ok: boolean;
  error?: string;
  columns: Column[];
  reps: Rep[];
  findings: Finding[];
  stats: Stat[];
  /** bar height (cm above its lowest point) and vertical bar speed (m/s, up positive), for the chart */
  series: { t: number[]; height: number[]; speed: number[] };
  events: { t: number; label: string }[];
  /** video times worth showing to the vision model */
  keyTimes: { t: number; label: string }[];
  scale: { source: "plate" | "height"; cmPerPx: number };
  side?: "left" | "right";
  window: [number, number];
  quality: { trackedPct: number; notes: string[] };
  /** mean concentric (lifting) bar speed across reps, m/s */
  meanSpeed: number | null;
}
