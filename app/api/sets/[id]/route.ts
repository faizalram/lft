import { db } from "@/lib/server/db";
import { HttpError, isUuid, requireUser, route } from "@/lib/server/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req: Request, ctx: Ctx) => {
  const userId = await requireUser();
  const { id } = await ctx.params;
  if (!isUuid(id)) throw new HttpError(404, "Set tidak ditemukan.");
  const [row] = (await db()`
    select id, load_kg, analysis, coach, created_at from lft_sets where id = ${id} and user_id = ${userId}`) as {
    id: string;
    load_kg: string | null;
    analysis: unknown;
    coach: unknown;
    created_at: string;
  }[];
  if (!row) throw new HttpError(404, "Set tidak ditemukan.");
  return Response.json({
    set: {
      id: row.id,
      loadKg: row.load_kg === null ? null : Number(row.load_kg),
      analysis: row.analysis,
      coach: row.coach,
      createdAt: new Date(row.created_at).toISOString(),
    },
  });
});

export const DELETE = route(async (_req: Request, ctx: Ctx) => {
  const userId = await requireUser();
  const { id } = await ctx.params;
  if (!isUuid(id)) throw new HttpError(404, "Set tidak ditemukan.");
  await db()`delete from lft_sets where id = ${id} and user_id = ${userId}`;
  return Response.json({ ok: true });
});
