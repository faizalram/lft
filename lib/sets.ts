import type { Analysis, Lift, View } from "./analysis/types";
import type { Coach } from "./coach";

export type SetSummary = {
  id: string;
  lift: Lift;
  view: View;
  loadKg: number | null;
  reps: number;
  meanSpeed: number | null;
  verdict: Coach["verdict"] | null;
  headline: string | null;
  createdAt: string;
};

export type SavedSet = {
  id: string;
  loadKg: number | null;
  analysis: Analysis;
  coach: Coach | null;
  createdAt: string;
};

export type { Coach };
