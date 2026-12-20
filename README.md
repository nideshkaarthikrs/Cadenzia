# Cadenzia

Cadenzia verifies payment claims, routes fee reminders, and records resolutions for recurring fees.

## Demo

- [Frontend dashboard](https://cadenzia.vercel.app/)
- [Backend API documentation](https://cadenzia-backend.onrender.com/docs)
- [Backend health check](https://cadenzia-backend.onrender.com/api/v1/health)

The frontend runs on Vercel. The FastAPI backend deploys from `main` on Render and connects to Supabase PostgreSQL. Set Render's `FRONTEND_ORIGIN` to `https://cadenzia.vercel.app` and Vercel's `NEXT_PUBLIC_API_BASE_URL` to `https://cadenzia-backend.onrender.com/api/v1`.

## Setup and integration

- [Backend](backend/README.md) covers migrations, seeding, voice session integration, and Razorpay Test Mode.
- [Frontend](frontend/README.md) covers dashboard setup and environment variables.
- [Voice AI](agent/README.md) covers ElevenLabs agent configuration.
- [Shared API contract](docs/Shared%20Contract.md) defines the interfaces between all three.

## Fresh demo data

From `backend/`, run `python scripts/seed_demo.py --run recording-1` with `DATABASE_URL` set to the hosted demo database. Use a new run name for each recording. The script creates a separate synthetic organisation and writes its IDs to `backend/seed_output.recording-1.json`.

In Vercel, set `NEXT_PUBLIC_DEMO_ORG_ID` and `NEXT_PUBLIC_DEMO_USER_ID` to the new IDs and redeploy the frontend. Before recording the verified-payment scenario, confirm that Arjun Kumar has ₹8,000 due and ₹0 paid. The previous demo run and its payment history remain available.

## Contributors

- [SRISANJAY G](https://github.com/SRISANJAYG) — Backend, PostgreSQL and Supabase setup, Render deployment, and Razorpay Test Mode integration.
- [Nidesh Kaarthik R S](https://github.com/nideshkaarthikrs) — Voice AI agent and ElevenLabs integration.
- [Prithviraj S](https://github.com/Prithviiraj-7) — Frontend and dashboard integration.
