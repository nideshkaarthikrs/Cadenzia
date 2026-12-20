# Cadenzia frontend

Next.js App Router dashboard for the verification-first recurring fee collection workflow. The shared contract lives in `../docs/Shared Contract.md`.

## Local development

```powershell
cd frontend
npm.cmd ci
Copy-Item .env.example .env.local
npm.cmd run dev
```

Open http://localhost:3000 after the backend is running and the environment values below are configured. The frontend reads all workspace records through the shared API. Enter the access key configured on the backend to sign in.

## Environment

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | Backend API root, locally `http://localhost:8000/api/v1`. |
| `NEXT_PUBLIC_DEMO_ORG_ID` | Organisation UUID supplied by the backend team. |
| `NEXT_PUBLIC_DEMO_USER_ID` | User UUID supplied by the backend team. |
| `NEXT_PUBLIC_VOICE_CONSOLE_ENABLED` | Set to `true` once the Voice AI team's console route is merged and connected. Defaults to `false`. |

The workspace access key is entered on `/access` and stored only in session storage. Set `DEMO_ACCESS_KEY` in the backend environment, never in a public frontend environment variable. The Voice console opens `/voice-preview` for API-backed call queues, account context and recorded call events until the Voice AI team's `/voice-console` route is enabled. Server-provided seeded records, payment simulations and benchmark simulations retain their labels.

## Shared frontend components

- `components/dashboard/primitives.tsx`: `KpiCard`, `Money`, `StatusBadge`, `ActionBadge`, `PauseBadge`, `LanguageBadge`, `PageHeader`, `EmptyState`, `ErrorState`, `LoadingState`, `JsonViewer`, `Timeline`, and `Time`.
- `components/dashboard/due-drawer.tsx`: shared fee history drawer.
- `components/ui/`: shadcn-compatible button, input, badge, tooltip, dialog and sheet primitives.
- `components/ui/interactive-hover-button.tsx`: reusable interactive action button with keyboard, disabled, and reduced-motion support. shadcn components live in `components/ui` and shared styles and theme variables live in `app/globals.css`.
- `lib/api.ts`: typed `api` methods and generic `request<T>` for shared API paths. All requests use the shared dashboard headers. Voice sessions can use `request<T>` with the session body defined in the contract.
- `lib/query-keys.ts`: shared TanStack query keys. Invalidate dues, due details, claims, escalations, overview and feed when conversation outcomes change.
- `types/api.ts`: dashboard and voice event contract types.
- The Voice AI role owns `app/(dashboard)/voice-console` and `components/calls`. Navigation passes `due_id` and, where available, `call_id`.

## Workspace workflows

Overview tracks outstanding fees, verified collections, pending claims and open escalations. Analytics contains collection outcomes, routing cost comparisons and benchmark results. Both views update their operational metrics every five seconds. Human review at `/queue` brings pending payment claims and critical escalations together, with the escalation list available at `/queue?tab=escalations`. Run the router from Receivables, review a due, log a payment claim, generate a payment link, review pending claims and resolve escalations. Import previews use the columns displayed in each import dialog. Payment simulation is available when the backend returns a simulated payment link.

## Verification

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run start
```

## Deployment

Pending team integration and deployment approval. Set the Vercel project root to `frontend` and configure the three required public API environment values before building. Use the deployed backend HTTPS API URL and the actual organisation and user IDs. Set the backend's `FRONTEND_ORIGIN` to the deployed frontend origin. Public Next.js environment values are embedded during the build, so rebuild after configuration changes. The access screen reports missing configuration rather than displaying synthetic records. Verify login and the API-backed workflows against the deployed backend before release.
