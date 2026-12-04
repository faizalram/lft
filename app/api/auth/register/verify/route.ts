import { verifyRegistrationResponse, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { db } from "@/lib/server/db";
import { HttpError, route } from "@/lib/server/http";
import { setSession, takeChallenge } from "@/lib/server/session";
import { relyingParty } from "@/lib/server/webauthn";

export const POST = route(async (req: Request) => {
  const response = (await req.json()) as RegistrationResponseJSON;
  const challenge = await takeChallenge();
  if (!challenge?.userId || !challenge.name) throw new HttpError(400, "Waktu daftar habis. Coba lagi.");

  const { rpID, origin } = relyingParty(req);
  const result = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
  });
  if (!result.verified || !result.registrationInfo) throw new HttpError(400, "Passkey tidak bisa diverifikasi. Coba lagi.");

  const { credential } = result.registrationInfo;
  const sql = db();
  await sql.transaction([
    sql`insert into lft_users (id, name) values (${challenge.userId}, ${challenge.name})`,
    sql`insert into lft_credentials (id, user_id, public_key, counter, transports)
        values (${credential.id}, ${challenge.userId}, ${isoBase64URL.fromBuffer(credential.publicKey)},
                ${credential.counter}, ${(credential.transports ?? []).join(",")})`,
  ]);
  await setSession(challenge.userId);
  return Response.json({ ok: true });
});
