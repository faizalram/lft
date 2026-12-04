/**
 * Turns the measured analysis (numbers from pose tracking on the phone) plus a few still frames
 * into coaching. Default: Qwen on Groq through the OpenAI-compatible API, same setup as Piring.
 * If the AI is unavailable, a rule-based version built from the measured findings is returned instead.
 */
import type { Analysis } from "../analysis/types";
import { RANK, rulesCoach, verdictFromFindings, type Coach, type Verdict } from "../coach";
import { HttpError } from "./http";

export type { Coach, Verdict };

export interface CoachInput {
  analysis: Analysis;
  loadKg: number | null;
  frames: { label: string; image: string }[];
}

const LIFT: Record<Analysis["lift"], string> = { squat: "back squat", bench: "bench press", deadlift: "conventional deadlift" };

const INSTRUCTIONS = `You are a strength coach reviewing one set filmed on a phone. The lifter trains for general strength: squatting to about parallel is fine, the priorities are safety first, then consistency, then efficiency.

You get:
1. Measurements from pose tracking that ran on the lifter's phone (approximate, about 2 to 5 cm or degrees of error).
2. Findings already detected from those measurements.
3. A few still frames from the hardest rep.

How to coach:
- Build your advice on the measured findings. Never invent numbers; only use numbers given to you.
- Look at the frames for what the measurements cannot see: lower or upper back rounding under load, head position, grip and wrist position, foot position, bar position on the back, elbows. Report only what is clearly visible, with a confidence. Still frames are small and from one angle, so say "rendah" confidence when unsure. Do not mention things you cannot see.
- At most 3 priorities, ordered by safety, then performance. Each has a short cue the lifter can think about mid-rep and one practical drill or fix.
- If the set looks good, say so plainly and give one thing to keep improving. Do not invent faults.
- Never diagnose injuries or pain. If something risks injury (for example clear lumbar rounding off the floor, bar crashing on the chest), say it calmly in "safety".
- verdict: "solid" when it is safe and efficient, "ok" when there are things to clean up, "fix" when something should change before adding weight.

Write in casual Bahasa Indonesia ("kamu"), like a friendly coach at the gym. Keep common gym terms in English (lockout, bar path, bracing, cue, setup). Keep it short: headline under 70 characters, summary 2 to 3 sentences.

Reply with one JSON object and nothing else:
{
  "verdict": "solid" | "ok" | "fix",
  "headline": "...",
  "summary": "...",
  "priorities": [{"title": "...", "why": "...", "cue": "...", "drill": "..."}],
  "positives": ["..."],
  "visual": [{"observation": "...", "confidence": "rendah" | "sedang" | "tinggi"}],
  "safety": "..." or null
}`;

function describe(a: Analysis, loadKg: number | null): string {
  const lines: string[] = [];
  lines.push(`Lift: ${LIFT[a.lift]}, filmed from the ${a.view === "side" ? "side" : "front (symmetry check only)"}.`);
  if (loadKg) lines.push(`Load: ${loadKg} kg.`);
  lines.push(`Bar tracked from: ${a.scale.source === "plate" ? "the plate (accurate)" : "body landmarks, scaled by body height (approximate)"}.`);
  lines.push("");
  lines.push("Set summary:");
  for (const s of a.stats) lines.push(`- ${s.label}: ${s.value}${s.note ? ` (${s.note})` : ""}`);
  lines.push("");
  lines.push("Per rep:");
  for (const r of a.reps) {
    const v = Object.entries(r.values)
      .filter(([, x]) => x !== null)
      .map(([k, x]) => `${k}=${x}`)
      .join(", ");
    lines.push(`- Rep ${r.n}: ${v}`);
  }
  lines.push("");
  lines.push(
    "Value keys: depth = thigh angle at the bottom in degrees (positive = below parallel); torso/backBreak/lockBack = back angle from the floor (90 = upright, above 90 = leaning back); hipRatio = how much faster the hips rose than the shoulders; drift/away = horizontal bar travel in cm; speed = mean lifting speed m/s; minV/minAt = slowest speed and where (% of the lift); touch/lockPos = bench bar position along the torso (0 = shoulder, 100 = hip); forearm = degrees from vertical at the chest; tilt = bar tilt in degrees; shift = hip shift in % of hip width; knee = knee width vs standing.",
  );
  lines.push("");
  lines.push("Findings from the measurements:");
  for (const f of a.findings) lines.push(`- [${f.severity}] ${f.title}: ${f.detail} (reps ${f.reps.join(", ")})`);
  if (a.quality.notes.length) {
    lines.push("");
    lines.push("Measurement notes:");
    for (const n of a.quality.notes) lines.push(`- ${n}`);
  }
  return lines.join("\n");
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function parseJson(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function clean(raw: Record<string, unknown>, a: Analysis): Coach {
  const ruleVerdict = verdictFromFindings(a.findings);
  const aiVerdict: Verdict = raw.verdict === "solid" || raw.verdict === "ok" || raw.verdict === "fix" ? raw.verdict : ruleVerdict;
  // The AI may raise the verdict (it can see the frames) but not wave away measured problems
  const verdict = RANK[aiVerdict] >= RANK[ruleVerdict] ? aiVerdict : ruleVerdict;
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  const priorities = arr(raw.priorities)
    .slice(0, 3)
    .map((p) => {
      const o = (p ?? {}) as Record<string, unknown>;
      return { title: str(o.title, 80), why: str(o.why, 300), cue: str(o.cue, 160), drill: str(o.drill, 200) };
    })
    .filter((p) => p.title);
  const visual = arr(raw.visual)
    .slice(0, 4)
    .map((v) => {
      const o = (v ?? {}) as Record<string, unknown>;
      const c = o.confidence === "tinggi" || o.confidence === "sedang" ? o.confidence : "rendah";
      return { observation: str(o.observation, 240), confidence: c as Coach["visual"][number]["confidence"] };
    })
    .filter((v) => v.observation);
  const fallback = rulesCoach(a);
  return {
    source: "ai",
    verdict,
    headline: str(raw.headline, 90) || fallback.headline,
    summary: str(raw.summary, 500) || fallback.summary,
    priorities: priorities.length ? priorities : fallback.priorities,
    positives: arr(raw.positives).map((p) => str(p, 160)).filter(Boolean).slice(0, 4),
    visual,
    safety: str(raw.safety, 300) || null,
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function retryAfterSeconds(res: Response): number {
  const ra = Number(res.headers.get("retry-after"));
  if (Number.isFinite(ra) && ra > 0) return Math.ceil(ra);
  const reset = res.headers.get("x-ratelimit-reset-tokens") ?? "";
  const m = /(?:(\d+)m)?([\d.]+)s/.exec(reset);
  if (m) return Math.ceil(Number(m[1] ?? 0) * 60 + Number(m[2]));
  return 60;
}

export async function coachSet(input: CoachInput): Promise<Coach> {
  const { analysis: a } = input;
  const key = process.env.AI_API_KEY;
  if (!key) return rulesCoach(a, "AI_API_KEY belum diisi di Vercel, jadi saran ini dibuat dari hasil ukur saja.");

  const baseUrl = (process.env.AI_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/+$/, "");
  const model = process.env.AI_MODEL || "qwen/qwen3.8-27b";
  const isGroq = baseUrl.includes("groq.com");

  const content: unknown[] = [];
  for (const f of input.frames.slice(0, 3)) {
    content.push({ type: "text", text: `Frame: ${f.label}` });
    content.push({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${f.image}` } });
  }
  content.push({ type: "text", text: `${describe(a, input.loadKg)}\n\nCoach this set. Reply with the JSON object only.` });

  const body = JSON.stringify({
    model,
    temperature: 0.3,
    top_p: 0.8,
    max_completion_tokens: 1500,
    response_format: { type: "json_object" },
    ...(isGroq ? { reasoning_effort: "none" } : {}),
    messages: [
      { role: "system", content: INSTRUCTIONS },
      { role: "user", content },
    ],
  });

  const call = () =>
    fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body,
    });

  try {
    let res = await call();
    if (res.status === 429) {
      const wait = retryAfterSeconds(res);
      if (wait <= 15) {
        await sleep(wait * 1000 + 500);
        res = await call();
      }
    }
    if (!res.ok) {
      const detail = await res.text();
      console.error("ai error", res.status, detail);
      const why =
        res.status === 401 || res.status === 403
          ? "AI_API_KEY di Vercel tidak valid"
          : res.status === 429
            ? "batas gratis AI sedang habis"
            : res.status === 404 || /model/i.test(detail)
              ? `model "${model}" tidak tersedia, cek AI_MODEL`
              : "AI sedang bermasalah";
      return rulesCoach(a, `${why[0].toUpperCase()}${why.slice(1)}, jadi saran ini dibuat dari hasil ukur saja.`);
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
    const out = parseJson(data.choices?.[0]?.message?.content ?? "");
    if (!out) return rulesCoach(a, "Jawaban AI tidak terbaca, jadi saran ini dibuat dari hasil ukur saja.");
    return clean(out, a);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    console.error(e);
    return rulesCoach(a, "AI tidak bisa dihubungi, jadi saran ini dibuat dari hasil ukur saja.");
  }
}
