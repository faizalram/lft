import {
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { db } from "@/lib/server/db";
import { HttpError, route } from "@/lib/server/http";
import { setSession, takeChallenge } from "@/lib/server/session";
import { relyingParty } from "@/lib/server/webauthn";

type CredRow = { id: string; user_id: string; public_key: string; counter: string | number; transports: string };

export const POST = route(async (req: Request) => {
  const response = (await req.json()) as AuthenticationResponseJSON;
  const challenge = await takeChallenge();
  if (!challenge) throw new HttpError(400, "Waktu masuk habis. Coba lagi.");

  const sql = db();
  const [cred] = (await sql`select * from lft_credentials where id = ${response.id}`) as CredRow[];
  if (!cred) throw new HttpError(400, "Passkey ini belum terdaftar di LFT. Buat akun dulu.");

  const { rpID, origin } = relyingParty(req);
  const result = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    credential: {
      id: cred.id,
      publicKey: isoBase64URL.toBuffer(cred.public_key),
      counter: Number(cred.counter),
      transports: cred.transports ? (cred.transports.split(",") as AuthenticatorTransport[]) : undefined,
    },
  });
  if (!result.verified) throw new HttpError(400, "Passkey tidak bisa diverifikasi. Coba lagi.");

  await sql`update lft_credentials set counter = ${result.authenticationInfo.newCounter} where id = ${cred.id}`;
  await setSession(cred.user_id);
  return Response.json({ ok: true });
});
