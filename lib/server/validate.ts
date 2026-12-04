import type { Analysis } from "../analysis/types";
import { HttpError } from "./http";

const LIFTS = new Set(["squat", "bench", "deadlift"]);
const VIEWS = new Set(["side", "front"]);

/** Light shape check on an analysis that came from the browser */
export function checkAnalysis(a: unknown): Analysis {
  const x = a as Analysis;
  if (!x || typeof x !== "object" || !LIFTS.has(x.lift) || !VIEWS.has(x.view) || !x.ok) throw new HttpError(400, "Data analisis tidak valid.");
  if (!Array.isArray(x.reps) || x.reps.length === 0 || x.reps.length > 60) throw new HttpError(400, "Jumlah rep tidak valid.");
  if (!Array.isArray(x.findings) || x.findings.length > 60) throw new HttpError(400, "Data analisis tidak valid.");
  if (JSON.stringify(x).length > 300_000) throw new HttpError(413, "Data analisis terlalu besar.");
  return x;
}

export function checkLoad(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 600) throw new HttpError(400, "Beban harus antara 0 dan 600 kg.");
  return Math.round(n * 10) / 10;
}
