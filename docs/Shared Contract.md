# SHARED CONTRACT AND CONTEXT

Read together by all three team members before 0:30. Identical to Parts 1 and 2 of every role prompt. Changes after 0:30 need team agreement.


You are one of three coding agents building one product at a six-hour hackathon. Each agent works for one team member with one role: **Backend**, **Voice AI**, or **Frontend**. Build only your role's scope (Part 3). Follow the shared contract (Part 2) exactly so the three parts connect without changes. If you think the contract must change, stop and tell your human first; they will agree it with the team.

Act as a senior engineer for your role. Do not invent API capabilities: check current official documentation (ElevenLabs, Razorpay, libraries) for exact method names and free-tier limits. If something described here does not exist, say so and propose the closest working alternative before building it.

Do not choose a product name or logo. Use `APP_NAME` from config.

## 1. The product

`APP_NAME` is a verification-first, policy-aware resolution engine for recurring fee collection. Beachhead customers: mid-to-premium coaching institutes and multi-branch schools in India (later: sports academies, music and dance schools, test prep). It is an overlay on the institute's existing fee records, following one workflow: **Import, Verify, Route, Resolve, Sync**.

Five core capabilities:
- **A. Payment claim verification.** When a guardian says "I already paid", the backend matches the claim against authorised transaction records with deterministic scoring. Strong match: apply it and stop reminders. Weak or no match: review task and pause reminders. Money changes only from verified evidence or signed webhooks, never from what the AI or guardian says.
- **B. Cost-aware channel routing.** Deterministic rules choose the cheapest correct next action per due: suppress, low-cost reminder, AI voice call, scheduled callback, human escalation, or wait. Every decision stores a rationale and its cost vs a fixed voice-calling baseline.
- **C. Policy-aware conversations.** The voice agent can only offer instalments, deferrals or waivers the backend policy engine returns. Refunds, cancellations, scholarship changes, disputes and open high-priority complaints go to a human.
- **D. Zero-migration overlay.** CSV import of dues and bank transactions, CSV/JSON export of reconciled outcomes. Payment links: the institute's existing link, else Razorpay test mode, else mock.
- **E. Outcome analytics.** Verified recovered amount, claims auto-verified vs pending, incorrect reminders prevented, staff hours saved, cost per verified resolution, promises kept and broken.

Languages: English (default opening), Tamil, Hindi. The agent opens in English and switches when the guardian speaks or asks for another language.

## 2. Demo scenarios (all must work in live and mock mode)
1. **Claim verified:** guardian says they paid ₹8,000 yesterday by UPI with a reference; it matches; due becomes paid; reminders stop.
2. **Claim not verified:** no match; review task; reminders paused 48 hours; agent says the accounts team will confirm.
3. **Instalment within policy:** guardian can't pay in full; backend allows a 2-part plan; guardian accepts; promise schedule created and read back.
4. **Out-of-policy request:** guardian asks for a 30% discount or a refund; backend refuses; agent explains politely and escalates.
5. **Open complaint hold:** guardian refuses to pay until a complaint about a cancelled batch is resolved; an open high-priority complaint exists; collection is held and escalated.
Plus a **language switch** from English to Tamil or Hindi.

## 3. Stack (fixed)
- Frontend: Next.js App Router, TypeScript strict, Tailwind with CSS-variable design tokens, shadcn/ui, Motion, Recharts, Lucide React, TanStack Query, TanStack Table, Zustand (UI state only), React Hook Form + Zod, ElevenLabs React SDK.
- Backend: Python 3.12+, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.0 async + asyncpg, Alembic, HTTPX AsyncClient, APScheduler (separate worker, P1), Pytest.
- Database: PostgreSQL only (local, Docker Compose or Supabase free tier via `DATABASE_URL`, SQLAlchemy only).
- Voice: ElevenLabs Agents, browser audio (no telephony), with webhook tools calling the deployed backend. Payments: mock, existing link, Razorpay test mode. Messaging: simulated only.
- Free tier only: no paid plans, purchased credits, phone numbers or real money.

## 4. Shared rules
- Feature freeze at 5:30 into the hackathon. P0 first, always.
- Mock mode must run real backend services and write real database records.
- All seeded and simulated data is labelled in the UI.
- Never commit secrets. `.env.example` lists every variable.
- Small commits to the shared monorepo; do not rewrite another role's files without telling them.

---

# PART 2: SHARED CONTRACT (DO NOT CHANGE WITHOUT TEAM AGREEMENT)

## 2.1 Repo layout
```text
project/
  frontend/            # Frontend role owns, except app/(dashboard)/voice-console and components/calls (Voice AI role)
  backend/
    app/
      api/v1/          # Backend role owns, except api/v1/voice_sessions.py (Voice AI role)
      providers/voice/ # Voice AI role owns
      ...              # everything else: Backend role
  agent/               # Voice AI role owns: ElevenLabs agent config, prompts, fixed lines, tool definitions
  docker-compose.yml  .env.example  README.md
```

## 2.2 Runtime
- Local backend: `http://localhost:8000`, base path `/api/v1`. Local frontend: `http://localhost:3000`. Env `NEXT_PUBLIC_API_BASE_URL` points at the backend (`http://localhost:8000/api/v1` locally, the deployed HTTPS URL in production).
- CORS allows `http://localhost:3000` and the deployed frontend URL from env `FRONTEND_ORIGIN`.
- Demo auth (mock): dashboard requests send headers `X-Org-Id` and `X-User-Id`. The seed script prints the demo org and user IDs and writes them to `frontend/.env.local` keys `NEXT_PUBLIC_DEMO_ORG_ID` and `NEXT_PUBLIC_DEMO_USER_ID`. The backend scopes every query by `X-Org-Id`.
- Access gate (because the app is deployed publicly): every dashboard and session request also sends `X-Demo-Key`, which the user types once on a simple password screen (kept in `sessionStorage`, never in frontend env). The backend rejects requests whose key does not match env `DEMO_ACCESS_KEY`. Voice tool endpoints use `X-Tool-Secret` instead (Section 2.7). This protects ElevenLabs credits and keeps strangers out.

## 2.3 Conventions
- Money: integer paise in every field ending `_paise`. Frontend formats as ₹ with Indian grouping.
- Time: ISO 8601 UTC strings. Frontend displays IST.
- IDs: UUID strings.
- List responses: `{ "items": [...], "total": int, "page": int, "page_size": int }`. Query params `page` (from 1) and `page_size` (default 20, max 100), plus `sort` and `order`.
- Errors: HTTP status plus `{ "error": { "code": "STRING_CODE", "message": "human text", "details": {} } }`.
- Phones in API responses are masked (`98XXXXXX21`) except in tool calls after identity passes.

## 2.4 Enums
- `org_type`: coaching | school | sports_academy | arts_school
- `language`: en | ta | hi
- `due_status`: open | partially_paid | paid | disputed | written_off
- `pause_reason`: claim_pending | hardship | dispute | complaint_hold | opt_out | escalation
- `channel_action`: SUPPRESS_VERIFIED | LOW_COST_REMINDER | AI_VOICE_CALL | SCHEDULED_CALLBACK | HUMAN_ESCALATION | WAIT
- `claim_status`: verified | probable | not_found | rejected
- `escalation_reason`: refund | dispute | complaint_hold | hardship | policy_exception | human_requested
- `ptp_status`: active | kept | broken | cancelled
- `record_type` (learner records): scholarship | refund_request | deferral_request | complaint
- `say_category` (tool responses tell the agent what kind of sentence to say): IDENTITY_OK | IDENTITY_FAILED | ACCOUNT_SUMMARY | CLAIM_VERIFIED | CLAIM_PROBABLE_REVIEW | CLAIM_NOT_FOUND_REVIEW | POLICY_OFFER | POLICY_DENIED | POLICY_ESCALATE | COMPLAINT_HOLD | PTP_CONFIRMED | PTP_INVALID | LINK_SENT | ESCALATED | DISPOSITION_SAVED | BLOCKED_BY_COMPLIANCE
- `actor_type`: user | ai_agent | system | webhook | scheduler

## 2.5 Core data (names the backend uses and the API exposes)
Tables: organizations (with org_type, timezone, calling window, frequency caps), users, learners, programs, guardians (preferred_language, consent timestamps, opted_out), fee_dues, learner_records, organization_policies, authorized_transactions, payment_claims, claim_match_candidates, channel_decisions, call_records (with identity_verified), call_events, communications, payment_records, promises_to_pay, escalations, scheduled_jobs, audit_logs, webhook_events, benchmark_runs.

## 2.6 Dashboard endpoints (Backend implements, Frontend consumes)

**Organisation**
- `GET /orgs/current` → `{ id, name, org_type, timezone, calling_window: {start:"08:00", end:"19:00"}, demo_override_active: bool }`
- `POST /orgs/current/demo-override` body `{ active: bool }` → same shape (writes audit log)

**Analytics**
- `GET /analytics/overview` →
```json
{ "verified_recovered_paise": 0, "claims_auto_verified": 0, "claims_pending_review": 0,
  "incorrect_reminders_prevented": 0, "staff_hours_saved": 0.0,
  "staff_hours_assumptions": { "minutes_per_manual_call": 6, "minutes_per_manual_claim_check": 15 },
  "cost_per_verified_resolution_paise": { "routing": 0, "fixed_calling": 0 },
  "ptp": { "due_this_week": 0, "kept": 0, "broken": 0 }, "is_seeded_data": true }
```
- `GET /analytics/trend?days=30` → `{ "points": [ { "date": "2026-12-01", "verified_paise": 0, "claims_verified": 0 } ] }`
- `GET /analytics/breakdown` → `{ "slices": [ { "outcome": "verified_paid" | "plan_agreed" | "in_review" | "escalated" | "open", "count": 0 } ] }`
- `GET /analytics/feed?limit=20` → `{ "items": [ { "id", "kind": "verified" | "paused" | "escalated" | "ptp" | "reminder_prevented", "message", "due_id", "created_at" } ] }`

**Dues and routing**
- `GET /dues?status=&action=&paused=&search=` → list of DueRow:
```json
{ "id", "learner_name", "program_name", "guardian_name", "guardian_phone_masked", "preferred_language",
  "instalment_label", "amount_paise", "paid_paise", "due_date", "days_overdue", "status",
  "reminders_paused", "pause_reason", "pause_until",
  "flags": ["scholarship" | "open_complaint" | "refund_pending" | "ptp_active" | "claim_pending"],
  "recommended_action", "rationale", "estimated_cost_paise", "priority_score", "last_contacted_at" }
```
- `GET /dues/{id}` → `{ "due": DueRow, "learner_records": [...], "timeline": [ { "id", "kind": "decision" | "message" | "call" | "claim" | "payment" | "ptp" | "escalation" | "pause" | "audit", "title", "detail", "actor_type", "created_at" } ] }`
- `POST /router/run` → `{ "decisions": int, "by_action": { "SUPPRESS_VERIFIED": 0, ... }, "messages_simulated": int }`
- `POST /dues/{id}/claims` body = `verify_payment_claim` tool body (without due_id) → same response as the tool
- `POST /dues/{id}/payment-link` body `{ "amount_paise": int }` → `{ "payment_id", "provider", "url", "is_simulated": true }`
- `POST /payments/mock/{payment_id}/simulate` → `{ "status": "verified", "due": DueRow }`

**Queue**
- `GET /claims?status=probable,not_found` → list of `{ "id", "due_id", "guardian_name", "learner_name", "claimed_amount_paise", "claimed_reference", "claimed_date", "claimed_method", "status", "confidence_score", "created_at", "candidates": [ { "transaction_id", "reference_id", "amount_paise", "txn_date", "payer_name", "source", "score", "breakdown": { "reference": 0, "amount": 0, "date": 0, "phone": 0, "name": 0 } } ] }`
- `POST /claims/{id}/approve` body `{ "transaction_id", "notes" }` → `{ "claim": {...}, "due": DueRow }`
- `POST /claims/{id}/reject` body `{ "notes" }` → `{ "claim": {...}, "due": DueRow }` (reminders resume)
- `GET /escalations?status=open,in_review` → list of `{ "id", "due_id", "guardian_name", "learner_name", "reason_code", "summary", "priority", "status", "call_id", "created_at" }`
- `POST /escalations/{id}/resolve` body `{ "notes", "resume_reminders": bool }` → escalation

**Policies, benchmark, import/export, audit (P1 unless noted)**
- `GET /policies` / `PUT /policies` → `{ "max_ptp_days", "max_instalment_parts", "min_amount_for_instalments_paise", "allow_discount_by_ai": false, "max_late_fee_waiver_paise", "max_deferral_days", "hold_on_open_high_priority_complaint": true, "auto_reconcile_exact_match": true, "auto_match_tolerance_paise", "always_human_request_types": ["refund","cancellation","scholarship_change","dispute"], "frequency_caps": { "calls_per_day": 1, "calls_per_week": 3, "messages_per_day": 1 }, "channel_costs_paise": { "reminder": 12, "voice_call": 900, "human_review": 4000 } }`
- `POST /benchmark/run` → `{ "fixed_calling": Metrics, "routing": Metrics, "is_simulated": true }` where Metrics = `{ "total_cost_paise", "verified_resolutions", "cost_per_verified_resolution_paise", "reminders_to_already_paid", "human_tasks" }`
- `GET /benchmark/latest` → same
- `POST /imports/dues` and `POST /imports/transactions` (multipart `file`, optional `dry_run=true`) → `{ "rows_total", "rows_valid", "errors": [ { "row", "message" } ], "onboarding_ms": int }`
- `GET /exports/ledger?format=csv|json`
- `GET /audit` → list of `{ "id", "actor_type", "actor_id", "action", "entity_type", "entity_id", "details", "created_at" }`
- `GET /jobs?status=` → list of scheduled jobs

## 2.7 Voice endpoints

**Sessions (Voice AI role implements in `api/v1/voice_sessions.py`, using Backend's call_records repository)**
- `POST /voice/sessions` body `{ "due_id", "mode": "live" | "mock" }` →
```json
{ "call_id": "uuid", "mode": "live", "agent_id": "string or null",
  "conversation_token": "string or null", "signed_url": "string or null",
  "dynamic_variables": { "call_id", "due_id", "institute_name", "guardian_first_name",
                         "preferred_language", "grievance_contact" } }
```
- `POST /voice/calls/{call_id}/end` body `{ "duration_seconds", "language_detected", "transcript": [ { "role": "agent" | "user", "text", "at" } ], "outcome_code" }` → `{ "ok": true }`

**Call events (Backend implements; the console inspector polls it every 1-2 s)**
- `GET /voice/calls/{call_id}/events` → `{ "items": [ { "seq", "tool", "args", "result", "say_category", "compliance": [ { "check", "passed", "detail" } ], "db_changes": [ { "entity_type", "entity_id", "change" } ], "created_at" } ] }`

**Tools (Backend implements; Voice AI registers them in ElevenLabs)**
- **Primary: ElevenLabs webhook (server) tools.** ElevenLabs calls the deployed FastAPI endpoints directly over HTTPS. The browser never sees or relays tool results. During local development before the backend is deployed, point the tools at a Cloudflare Quick Tunnel to the backend developer's machine.
- **Who calls each tool endpoint:**
  - Live calls: ElevenLabs, with header `X-Tool-Secret` (env `VOICE_TOOL_SECRET`, stored as a secret in the ElevenLabs tool config). Every tool body includes `call_id`, filled from the `call_id` dynamic variable. The backend resolves the organisation and due from `call_id`, so no org header is needed.
  - Mock mode: the browser simulator, with headers `X-Org-Id`, `X-Demo-Key` and the same body (including `call_id`). The backend accepts this only when that call was created with `mode: "mock"`. A browser can never call tools for a live call.
- **Idempotency:** ElevenLabs does not send idempotency keys, so the backend derives one from `call_id + tool_name + normalised args` and returns the stored response for repeats. Mock mode may also send `X-Idempotency-Key`.
- **Security rule:** the backend is the only source of truth. It validates every argument, enforces identity and compliance, and writes all state. No tool result can be forged from the browser in live calls.
- **Fallback (only if webhook tools fail on the day):** client tools in `@elevenlabs/react` that relay to the same endpoints. Not built unless needed.
- `POST /voice/tools/{tool_name}`
- Body: the tool's fields from the table below, plus `call_id` (required for every tool).
- Response for every tool: `{ "ok": bool, "say_category": SayCategory, "result": { ... }, "error": null | { "code", "message" } }`. Respond within 3 seconds; ElevenLabs waits for the response before the agent speaks.
- Every tool call is written to `call_events` with compliance checks and db changes.
- Identity gate: every tool except `verify_guardian_identity` and `record_disposition` returns `IDENTITY_FAILED` with `ok:false` until identity passes for that call.

| tool_name | body | result | notes |
|---|---|---|---|
| `verify_guardian_identity` | `{ due_id, learner_name, dob_or_phone_last4 }` | `{ verified: bool, attempts_left: int }` | 2 attempts max; then end politely |
| `get_account_context` | `{ due_id }` | `{ learner_name, program_name, dues: [ { due_id, instalment_label, amount_paise, paid_paise, due_date } ], flags, policy_summary: { instalments_allowed, max_instalment_parts, max_ptp_days, deferral_allowed } }` | amounts from DB only |
| `verify_payment_claim` | `{ due_id, claimed_amount_paise, reference_hint?, payment_date, method }` | `{ claim_id, status, confidence_score, pause_until? }` | say_category CLAIM_VERIFIED / CLAIM_PROBABLE_REVIEW / CLAIM_NOT_FOUND_REVIEW |
| `evaluate_policy_action` | `{ due_id, requested_action: "instalment" \| "deferral" \| "discount" \| "late_fee_waiver" \| "refund" \| "cancellation" \| "scholarship_change", requested_days?, requested_instalments?, requested_amount_paise?, note? }` | `{ allowed, approved_terms: { option_id, parts: [ { amount_paise, due_date } ] } \| null, hold_triggered, requires_human_escalation, explanation_for_customer }` | say_category POLICY_OFFER / POLICY_DENIED / POLICY_ESCALATE / COMPLAINT_HOLD |
| `accept_policy_option` | `{ due_id, option_id }` | `{ promises: [ { ptp_id, amount_paise, promised_date } ] }` | only option_ids issued in this call |
| `record_promise_to_pay` | `{ due_id, promised_amount_paise, promised_date }` | `{ ptp_id }` | PTP_CONFIRMED or PTP_INVALID (outside policy) |
| `create_payment_link` | `{ due_id, amount_paise }` | `{ payment_id, url, is_simulated }` | LINK_SENT; never marks paid |
| `create_escalation` | `{ due_id, reason_code, summary }` | `{ escalation_id, pause_reason }` | ESCALATED |
| `record_disposition` | `{ due_id, disposition: "wrong_number" \| "opt_out" \| "call_back_later", callback_at? }` | `{ saved: true }` | opt_out is permanent |

Any tool that would trigger outreach outside compliance returns `BLOCKED_BY_COMPLIANCE`.

## 2.8 Seed data (Backend creates; everyone relies on it)
Organisation "Apex Learning Academy, Chennai" (org_type coaching, Asia/Kolkata). About 120 learners and guardians with mixed preferred languages. Named fixtures every role can rely on:

| Fixture | Guardian | Learner | Identity answer | Purpose |
|---|---|---|---|---|
| `DEMO_VERIFIED` | Ramesh Kumar | Arjun Kumar | DOB 2009-04-12 or phone last4 4821 | ₹8,000 due; bank transaction ₹8,000 yesterday, reference `UPI412345678901` |
| `DEMO_NOT_FOUND` | Priya Sharma | Ananya Sharma | DOB 2010-08-03 or last4 7712 | ₹12,000 due; no matching transaction |
| `DEMO_INSTALMENT` | Lakshmi Narayanan | Karthik N | DOB 2008-11-21 or last4 3390 | ₹24,000 due; eligible for 2 parts |
| `DEMO_DISCOUNT_REFUND` | Suresh Iyer | Meera Iyer | DOB 2009-01-30 or last4 5504 | ₹18,000 due; asks discount/refund |
| `DEMO_COMPLAINT` | Fatima Begum | Ayaan Khan | DOB 2010-06-15 or last4 6617 | ₹15,000 due; open high-priority complaint "batch cancelled" |

Plus a near-match transaction producing `probable`, and several already-paid guardians who a fixed calling schedule would wrongly call. Seed policy: 2 instalments for dues above ₹10,000; deferral up to 15 days once per term; max promise 15 days; AI discounts off; late-fee waiver ceiling ₹500; refunds, cancellations, scholarship changes and disputes always human. Seed channel costs: reminder 12 paise, voice call 900 paise, human review 4000 paise. All data synthetic. The seed script prints fixture due IDs and writes them to `backend/seed_output.json`.

## 2.9 Integration checkpoints
- **0:30** contract frozen.
- **1:30** backend deployed with seed data (stubs allowed) so ElevenLabs webhook tools can reach it. Until then, tunnel.
- **2:30 Sync 1:** backend serves all P0 endpoints. Frontend switches from mock JSON to the API and is deployed. Voice AI's webhook tools hit the deployed backend.
- **4:30 Sync 2:** all 5 scenarios pass on the deployed app, in mock mode and live.
- **5:30** feature freeze. Final deploy, rehearsals on the deployed URL, backup video. The local setup stays ready as a fallback.

## 2.10 Deployment (all free tiers; check current limits before relying on them)
| Piece | Host | Owner | Notes |
|---|---|---|---|
| Database | Supabase or Neon free Postgres | Backend | Run `alembic upgrade head` and the seed script against it |
| Backend | Render free web service (or another free host with HTTPS) | Backend | Start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Free services may sleep when idle: open `/api/v1/health` a few minutes before testing and judging. No separate worker; use the "Run Channel Router" button. |
| Frontend | Vercel Hobby | Frontend | HTTPS is required for the microphone. Set `NEXT_PUBLIC_API_BASE_URL` to the backend URL. |
| ElevenLabs | Agent settings | Voice AI | Webhook tool URLs point at the deployed backend; add the frontend domain to the agent's allowed origins if that setting exists. |

Environment variables (all in `.env.example`): `DATABASE_URL`, `FRONTEND_ORIGIN`, `DEMO_ACCESS_KEY`, `VOICE_TOOL_SECRET`, `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_ID`, `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_DEMO_ORG_ID`, `NEXT_PUBLIC_DEMO_USER_ID`. Secrets are set in each host's dashboard, never committed. The backend exposes `GET /api/v1/health` returning `{ "ok": true, "db": true }`.

Synthetic data only on the public deployment; the password screen says "Demo with synthetic data".

---
