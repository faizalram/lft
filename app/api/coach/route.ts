import { coachSet } from "@/lib/server/coach";
import { HttpError, requireUser, route } from "@/lib/server/http";
import { checkAnalysis, checkLoad } from "@/lib/server/validate";

export const maxDuration = 60;

export const POST = route(async (req: Request) => {
  await requireUser();
  const body = (await req.json()) as { analysis?: unknown; loadKg?: unknown; frames?: { label?: unknown; image?: unknown }[] };
  const analysis = checkAnalysis(body.analysis);
  const frames = (Array.isArray(body.frames) ? body.frames : []).slice(0, 3).map((f) => {
    const image = typeof f.image === "string" ? f.image : "";
    if (!/^[A-Za-z0-9+/=]+$/.test(image) || image.length > 600_000) throw new HttpError(400, "Gambar tidak valid.");
    return { label: typeof f.label === "string" ? f.label.slice(0, 80) : "Frame", image };
  });
  const coach = await coachSet({ analysis, loadKg: checkLoad(body.loadKg), frames });
  return Response.json({ coach });
});
