# Cadenzia frontend

Next.js App Router dashboard for the verification-first recurring fee collection workflow. The shared contract lives in `../docs/Shared Contract.md`.

## Local development

```powershell
cd frontend
npm.cmd ci
Copy-Item .env.example .env.local
npm.cmd run dev
```

Open http://localhost:3000. In frontend preview mode, enter any non-empty demo key. The preview uses synthetic data stored in browser local storage. It is intended for UI development before integration with the real backend.

## Environment

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | Backend API root, locally `http://localhost:8000/api/v1`. |
| `NEXT_PUBLIC_DEMO_ORG_ID` | Organisation UUID from the backend seed output. |
| `NEXT_PUBLIC_DEMO_USER_ID` | User UUID from the backend seed output. |
| `NEXT_PUBLIC_USE_MOCK_API` | `true` for local synthetic preview, `false` for the actual backend. |

The demo access key is entered on `/access` and stored only in session storage. Set the real key in the backend environment. For real integration, use the seeded org and user IDs and set `NEXT_PUBLIC_USE_MOCK_API=false`. The voice mock conversation simulator must use the actual backend in this configuration.

## Shared frontend components

- `components/dashboard/primitives.tsx`: `KpiCard`, `Money`, `StatusBadge`, `ActionBadge`, `PauseBadge`, `LanguageBadge`, `PageHeader`, `EmptyState`, `ErrorState`, `LoadingState`, `JsonViewer`, `Timeline`, and `Time`.
- `components/dashboard/due-drawer.tsx`: shared fee history drawer.
- `components/ui/`: shadcn-compatible button, input, badge, tooltip, dialog and sheet primitives.
- `lib/api.ts`: typed `api` methods and generic `request<T>` for shared API paths. All requests use the shared dashboard headers. Voice sessions can use `request<T>` with the session body defined in the contract.
- `lib/query-keys.ts`: shared TanStack query keys. Invalidate dues, due details, claims, escalations, overview and feed when conversation outcomes change.
- `types/api.ts`: dashboard and voice event contract types.
- The Voice AI role owns `app/(dashboard)/voice-console` and `components/calls`. Navigation passes `due_id` and, where available, `call_id`.

## Frontend preview workflows

Overview tracks outstanding fees, verified collections, pending claims and open escalations. Analytics contains routing efficiency, automation metrics and benchmark comparisons. Both views update their operational metrics every five seconds. Human review at `/queue` brings pending payment claims and critical escalations together, with the escalation list available at `/queue?tab=escalations`. Run the router from Receivables, review a due, log a payment claim, generate and simulate a payment link, review pending claims and resolve escalations. For an exact claim, select Arjun Kumar, enter ₹8,000, use the UPI reference `UPI412345678901` and yesterday's date. Import previews use the columns displayed in each import dialog. Clear the browser's `cadenzia-mock-v1` local storage entry to reset the synthetic preview.

## Verification

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run start
```

## Deployment

Pending team integration. Vercel URL will be added when deployment is authorized. Set the Vercel project root to `frontend`, use the actual backend URL, and configure the backend's `FRONTEND_ORIGIN` with the resulting frontend origin.
