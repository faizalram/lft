import { db } from "@/lib/server/db";
import { HttpError, requireUser, route } from "@/lib/server/http";
import { checkAnalysis, checkLoad } from "@/lib/server/validate";

export type SetRow = {
  id: string;
  lift: "squat" | "bench" | "deadlift";
  view: "side" | "front";
  load_kg: string | null;
  reps: number;
  mean_speed: string | null;
  verdict: string | null;
  headline: string | null;
  created_at: string;
};

export const GET = route(async () => {
  const userId = await requireUser();
  const rows = (await db()`
    select id, lift, view, load_kg, reps, mean_speed, verdict, coach->>'headline' as headline, created_at
    from lft_sets where user_id = ${userId}
    order by created_at desc limit 200`) as SetRow[];
  return Response.json({
    sets: rows.map((r) => ({
      id: r.id,
      lift: r.lift,
      view: r.view,
      loadKg: r.load_kg === null ? null : Number(r.load_kg),
      reps: r.reps,
      meanSpeed: r.mean_speed === null ? null : Number(r.mean_speed),
      verdict: r.verdict,
      headline: r.headline,
      createdAt: new Date(r.created_at).toISOString(),
    })),
  });
});

export const POST = route(async (req: Request) => {
  const userId = await requireUser();
  const body = (await req.json()) as { analysis?: unknown; coach?: unknown; loadKg?: unknown };
  const analysis = checkAnalysis(body.analysis);
  const loadKg = checkLoad(body.loadKg);
  const coach = body.coach && typeof body.coach === "object" ? body.coach : null;
  if (coach && JSON.stringify(coach).length > 20_000) throw new HttpError(413, "Data coach terlalu besar.");
  const verdict = coach && typeof (coach as { verdict?: unknown }).verdict === "string" ? (coach as { verdict: string }).verdict.slice(0, 10) : null;
  const id = crypto.randomUUID();
  await db()`
    insert into lft_sets (id, user_id, lift, view, load_kg, reps, mean_speed, verdict, analysis, coach)
    values (${id}, ${userId}, ${analysis.lift}, ${analysis.view}, ${loadKg}, ${analysis.reps.length},
            ${analysis.meanSpeed}, ${verdict}, ${JSON.stringify(analysis)}::jsonb, ${coach ? JSON.stringify(coach) : null}::jsonb)`;
  return Response.json({ id });
});
