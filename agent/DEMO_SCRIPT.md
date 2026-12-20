# 3-minute demo script

Roles: **Driver** (clicks), **Voice** (plays the guardian on the laptop mic), **Narrator** (talks to judges). One person can do Driver + Narrator.

## Before judging (T-10 min)
1. Open `<backend>/api/v1/health` so the free Render service wakes up (expect `{ "ok": true, "db": true }`).
2. Reset seed data (Backend's seed script) so the fixtures are open again.
3. Open the deployed app, enter the demo key, open the Outcomes dashboard and the Voice Console in two tabs.
4. Headset on for Voice; check Chrome mic permission for the deployed domain.
5. Live minutes left on ElevenLabs: need at least 4 (free tier is 15/month in total).

## Run (3:00)
- **0:00–0:20 Outcomes dashboard.** Narrator: "Institutes chase fees by phone and spreadsheet. A third of 'unpaid' guardians have already paid. We verify first, then route to the cheapest correct action." Point at verified recovered, claims auto-verified, reminders prevented.
- **0:20–1:30 Scenario 1 live, English → Tamil.** Driver: Voice Console → chip **Arjun Kumar** → **Live Voice** → **Start call**. Point at the green compliance pre-check.
  - Agent opens in English. Voice: "வணக்கம், தமிழில் பேசலாமா?" (switches to Tamil).
  - Identity: "Arjun Kumar, பிறந்த தேதி 12 ஏப்ரல் 2009".
  - Voice: "நேற்று UPI-ல எட்டாயிரம் ரூபாய் கட்டிட்டேன், reference UPI412345678901."
  - Narrator points at the inspector: `verify_guardian_identity` → `get_account_context` → `verify_payment_claim` = CLAIM_VERIFIED, db change "Due …: open → paid", reminders stopped. "The AI never marks anything paid. The backend matched a real bank record."
- **1:30–2:30 Scenario 5 (or 3) in mock mode.** Driver: **Mock Mode** → preset **Open complaint hold**. Narrator: "Same real backend, scripted guardian, so we save voice credits." Point at COMPLAINT_HOLD, escalation created, collection paused. (Scenario 3 alternative: **Instalment within policy** → POLICY_OFFER with 2 parts read back → promises created.)
- **2:30–3:00 Outcomes dashboard again.** Refresh: verified recovered up by ₹8,000, one escalation, reminders prevented up. Close: "Verification-first, policy-aware, zero migration."

## If voice fails
- Mic/permission error or no audio within 5 s → press **End call**, switch to **Mock Mode**, run preset **Language switch (Tamil)**: same tools, same DB changes, Tamil transcript.
- ElevenLabs out of minutes or 502 VOICE_PROVIDER_ERROR → mock mode for everything; then play the 60 s backup video for the live-voice moment.
- Backend asleep / 5xx → run the local stack (`docker compose up`, local frontend) and repeat.
