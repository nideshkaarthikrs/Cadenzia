# Backend

FastAPI and PostgreSQL for the Cadenzia demo. The demo organisation, people, transactions, and communications are synthetic.

## Local setup on Windows

From the repository root in PowerShell:

```powershell
Copy-Item .env.example .env
docker compose up -d db
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe scripts/seed_demo.py
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

Set `DEMO_ACCESS_KEY` and `VOICE_TOOL_SECRET` to separate private values in the root `.env` before starting Uvicorn. If using an existing PostgreSQL installation, create a dedicated database and point `DATABASE_URL` at it instead of starting Compose. Use a `postgresql+asyncpg://` URL.

Open `http://localhost:8000/docs` for the API or check `http://localhost:8000/api/v1/health` for PostgreSQL readiness. The seed prints the demo IDs and saves them in `backend/seed_output.json`. Use those IDs and the demo key in `X-Org-Id`, `X-User-Id`, and `X-Demo-Key`. The frontend owner can use the same IDs for their environment configuration. To start a fresh rehearsal on the same database, run `python scripts/seed_demo.py --run recording-1` from `backend/`, using a new name each time. This creates a separate synthetic organisation and saves its IDs in `seed_output.recording-1.json`. Use the new IDs in the frontend configuration or direct API requests. The previous organisation and payment history remain available.

## Demo and tests

In Bash from the repository root, export the demo key and run:

```bash
DEMO_LOCAL_CALLS=1 PYTHON="$PWD/backend/.venv/Scripts/python.exe" bash backend/scripts/demo_calls.sh
```

Use an absolute path for `PYTHON` or activate the virtual environment and omit it. The script changes into `backend/`. Local call mode uses the call repository directly. Omit `DEMO_LOCAL_CALLS` once the Voice AI teammate's `/voice/sessions` route is available. Run it on a fresh demo seed, before running the router. This gives the complaint fixture an initial browser session in which to record its hold. The router also detects and holds the complaint independently. Starting new collection calls after a hold is blocked.

```powershell
cd backend
$env:TEST_DATABASE_URL = "postgresql+asyncpg://cadenzia:cadenzia@127.0.0.1:5432/cadenzia"
.\.venv\Scripts\python.exe -m pytest -q
```

The integration test creates and removes its own isolated PostgreSQL schema. It tests all five demo scenarios, live-webhook header authentication, identity gating, simultaneous claim retries, mock checkout retries, and repeat router runs. Live-webhook authentication tests send HTTP requests directly to FastAPI. A real browser audio session requires the teammate's ElevenLabs configuration.

Local verification on Python 3.13 and PostgreSQL 18 covers all five curl scenarios, leased job retries, signed test webhook deduplication, both CSV uploads and ledger downloads, and rejected upload formats. Alembic checks the migrated schema against the application models.

## Voice AI handoff

Set `GRIEVANCE_CONTACT` in Render to the team's approved demo contact number, including the country code. It overrides the seeded organisation's contact in the voice session, so an existing hosted database can be used without reseeding.

Import `dashboard_context` from `app.core` and `create_call(ctx, due_id, mode)` and `end_call(ctx, call_id, duration_seconds, language_detected, transcript, outcome_code)` from `app.services.calls`. Commit the call reservation before the external token request. Send the returned call ID as the `call_id` dynamic variable. Live tools use `X-Tool-Secret`. Browser mock tools use `X-Org-Id` and `X-Demo-Key`. The dashboard event feed uses all three dashboard headers.

## CSV formats

Send a UTF-8 `.csv` file in multipart field `file`, up to 2 MB and 5,000 data rows. UTF-8 with a BOM also works. `?dry_run=true` validates rows without importing them. Use synthetic records for public demo deployments.

- `POST /api/v1/imports/dues` accepts `learner_name,guardian_name,amount_paise,due_date`. The optional `instalment_label` distinguishes fees due on the same date. It also accepts `id,learner_id,amount_paise,due_date,instalment_label` for existing learners. New contacts imported by name are created without identity evidence or outreach consent.
- `POST /api/v1/imports/transactions` expects `reference_id,amount_paise,txn_date` and accepts `payer_name,payer_phone,source`. The default source is `bank`. Dates are `YYYY-MM-DD` and money is integer paise.
- `GET /api/v1/exports/ledger?format=csv` downloads `ledger.csv`. Use `format=json` for `ledger.json`. CSV export escapes spreadsheet formula prefixes in labels, and JSON preserves the original labels.

## Hosted configuration

Set the Render service root to `backend`, build with `python -m pip install --upgrade pip && python -m pip install -r requirements.txt`, and start with:

```sh
uvicorn app.main:app --host 0.0.0.0 --port "$PORT"
```

Set `DATABASE_URL`, the deployed HTTPS `FRONTEND_ORIGIN`, and the two private access keys in the service environment. Run Alembic and the seed from a trusted development environment against the hosted demo database before deploying. The API connects as the table owner using the same database credentials as the migration runner. Disable Supabase's Data API because FastAPI serves the application endpoints. Use the generated organisation and user IDs in the frontend host. Verify and warm `/api/v1/health` before demo calls. The API exposes the manual router and stores callbacks for staff or a worker to act on.

## Optional backend integrations

- Start the separate local worker from `backend/` with `python -m app.workers.scheduler`. It processes scheduled simulated reminders, promise checks, pause expiry, and callback readiness. Callbacks are made in the browser by the Voice AI integration. The free hosted demo can use the manual router without a worker.
- For Razorpay, set `RAZORPAY_TEST_KEY_ID`, `RAZORPAY_TEST_KEY_SECRET`, and `RAZORPAY_TEST_WEBHOOK_SECRET`. Register `payment_link.paid` for `POST /api/v1/payments/razorpay/webhook` in Test Mode. The dashboard requests the test link. Voice tools reuse a matching ready test link and otherwise issue a mock link, keeping gateway HTTP out of the tool transaction.
- An existing HTTPS payment link may be returned for an eligible non-seeded due. Sending a link leaves the ledger unchanged until the backend receives payment evidence.
