import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { env } from "./env";

let client: NeonQueryFunction<false, false> | null = null;

/** Tagged-template SQL client. Usage: await db()`select * from lft_sets where id = ${id}` */
export function db(): NeonQueryFunction<false, false> {
  if (!client) client = neon(process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? env("DATABASE_URL"));
  return client;
}
