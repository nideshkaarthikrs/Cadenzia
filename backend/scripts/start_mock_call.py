"""Create a local demo call when the Voice AI session route is unavailable."""
import asyncio
import sys
from pathlib import Path
from uuid import UUID

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core import Context, organization
from app.db import sessions
from app.services.calls import create_call


async def run(org_id, user_id, due_id):
    async with sessions()() as db, db.begin():
        org = await organization(db, UUID(org_id))
        if not org["is_seeded"]:
            raise SystemExit("This command requires a synthetic demo organisation")
        call = await create_call(Context(db, org, UUID(user_id)), UUID(due_id), "mock")
        print(call["id"])


if __name__ == "__main__":
    asyncio.run(run(*sys.argv[1:]))
