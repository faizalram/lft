# LFT

Film one set of squat, bench press or deadlift. LFT tracks your body (and the bar, if you mark the plate)
rep by rep on your phone, measures what matters, and a coach (AI, or rules if the AI is unavailable)
tells you what to fix first.

- **Video never leaves the phone.** Pose tracking (MediaPipe) runs in the browser. Only numbers and
  2–3 still frames of the hardest rep go to the AI. History stores numbers and coaching text only.
- **Passkeys + invite code**, same as Piring. For you and friends.
- **Synced history** in Neon Postgres, with a speed trend at the same load.

## What it measures

| Lift | Side view (full analysis) | Front view (symmetry) |
|---|---|---|
| Squat | depth vs parallel, torso angle, hips rising first (good morning), bar drift over midfoot, heel lift, tempo, sticking point | bar tilt, hip shift, knees caving |
| Bench | touch point on the chest, lockout position, elbow lockout, forearm angle (elbow flare/tuck), butt lift, pause vs bounce, sticking point | bar tilt |
| Deadlift | setup (hips sinking then rising), back angle at the break, hips shooting up, bar drifting away, sticking point, lockout lean-back or soft lockout | bar tilt, hip shift, knees caving |

All lifts: reps, mean lifting speed (m/s), speed loss across the set.
The AI also looks at the still frames for things the numbers can't see (rounded back, grip, head, feet) and says how sure it is.

Marking the plate (tap its centre, then its rim) gives the real scale (45 cm plate) and a true bar path.
Without it, the bar is followed from the body and scaled from your height, so speeds are estimates and bar path is not reported.

## Deploy on Vercel

1. Put this folder in a new GitHub repo and import it in Vercel (framework: Next.js, no other settings).
2. **Database:** Vercel > Storage > Neon (or reuse Piring's database: every table here starts with `lft_`, so nothing collides).
   Open the Neon SQL Editor, paste `schema.sql`, run it once.
3. **Environment variables** (Settings > Environment Variables):
   - `SESSION_SECRET`: any long random string (`npm run secrets` prints one)
   - `INVITE_CODE`: the code friends type to sign up
   - `DATABASE_URL`: added for you if you connected Neon through Vercel Storage
   - `AI_API_KEY`: your Groq key (the one Piring uses works)
   - optional `AI_BASE_URL`, `AI_MODEL` (defaults: Groq, `qwen/qwen3.8-27b`)
4. Redeploy. Open the site on your phone, sign up with the invite code, and add it to the home screen.

Passkeys are tied to the domain, so sign up on the domain you'll keep using.

## Filming tips (also shown in the app)

- Prop the phone up; don't hold it. Side view: perpendicular to the bar, 3–4 m away, at hip height (bench: bench height).
- Whole body and the near plate in frame from before the first rep to after the last.
- One set per video, up to 2 minutes.

## Notes

- First analysis downloads the pose model (about 9 MB from Google) and the runtime (about 14 MB from this site); both are cached after.
- Processing runs on the phone: roughly 1–2 minutes for a 20 s clip, faster on newer phones.
- MediaPipe normally sends anonymous usage pings to Google; the app's Content-Security-Policy blocks them.
- Thresholds are for general strength training (parallel-ish squat depth is fine). They live in `lib/analysis/lifts.ts`.

## Code map

- `lib/pose.ts`: MediaPipe in the browser, frame sampling
- `lib/plate.ts`: plate tracker (template matching)
- `lib/analysis/`: signals, rep detection, per-lift measurements and findings
- `lib/server/coach.ts`: AI coaching (OpenAI-compatible API) with rule-based fallback in `lib/coach.ts`
- `app/api/`: passkey auth, coach, sets history
