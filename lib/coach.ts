/** Coaching shape shared by the server (AI) and the browser (fallback built from the measurements). */
import type { Analysis, Finding } from "./analysis/types";

export type Verdict = "solid" | "ok" | "fix";

export interface Coach {
  source: "ai" | "rules";
  verdict: Verdict;
  headline: string;
  summary: string;
  priorities: { title: string; why: string; cue: string; drill: string }[];
  positives: string[];
  visual: { observation: string; confidence: "rendah" | "sedang" | "tinggi" }[];
  safety: string | null;
  note?: string;
}

export function verdictFromFindings(findings: Finding[]): Verdict {
  if (findings.some((f) => f.severity === "risk")) return "fix";
  if (findings.some((f) => f.severity === "warn")) return "ok";
  return "solid";
}

export const RANK: Record<Verdict, number> = { solid: 0, ok: 1, fix: 2 };

export function rulesCoach(a: Analysis, note?: string): Coach {
  const problems = a.findings.filter((f) => f.severity !== "good");
  const good = a.findings.filter((f) => f.severity === "good");
  const verdict = verdictFromFindings(a.findings);
  const top = problems[0];
  return {
    source: "rules",
    verdict,
    headline: top ? top.title : "Set ini rapi",
    summary: top
      ? `${problems.length === 1 ? "Ada satu hal" : `Ada ${problems.length} hal`} yang terukur di set ini. Mulai dari yang paling atas.`
      : "Tidak ada masalah yang terukur dari video ini. Pertahankan setup dan tempo yang sama.",
    priorities: problems.slice(0, 3).map((f) => ({ title: f.title, why: f.detail, cue: f.cue, drill: "" })),
    positives: good.map((f) => f.title),
    visual: [],
    safety: null,
    note,
  };
}

