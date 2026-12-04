import { db } from "@/lib/server/db";
import { HttpError, requireUser, route } from "@/lib/server/http";
import { clearSession } from "@/lib/server/session";

type UserRow = { id: string; name: string; height_cm: number | null };

export const GET = route(async () => {
  const userId = await requireUser();
  const [user] = (await db()`select id, name, height_cm from lft_users where id = ${userId}`) as UserRow[];
  if (!user) {
    await clearSession();
    throw new HttpError(401, "Masuk dulu.");
  }
  return Response.json({ user: { id: user.id, name: user.name, heightCm: user.height_cm } });
});

export const PATCH = route(async (req: Request) => {
  const userId = await requireUser();
  const { heightCm } = (await req.json()) as { heightCm?: unknown };
  const h = Number(heightCm);
  if (!Number.isInteger(h) || h < 120 || h > 230) throw new HttpError(400, "Tinggi badan harus antara 120 dan 230 cm.");
  await db()`update lft_users set height_cm = ${h} where id = ${userId}`;
  return Response.json({ ok: true });
});
