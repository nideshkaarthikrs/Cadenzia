import asyncio
import logging
from datetime import timedelta
from uuid import uuid4

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import and_, delete, or_, select, update

from app import models as m
from app.core import Context, get, local_now, now, one, organization
from app.db import engine, sessions
from app.services import claims, routing

MAX_ATTEMPTS = 3
LEASE = timedelta(seconds=45)
log = logging.getLogger(__name__)


async def lease_job():
    async with sessions()() as db, db.begin():
        current = now()
        expired = and_(m.jobs.c.status == "running", m.jobs.c.lease_until <= current)
        candidate = await one(db, select(m.jobs).where(
            or_(and_(m.jobs.c.status == "pending", m.jobs.c.run_at <= current), expired),
        ).order_by(m.jobs.c.run_at, m.jobs.c.id).limit(1).with_for_update(skip_locked=True))
        if candidate is None:
            return None
        selector = update(m.jobs).where(
            m.jobs.c.organization_id == candidate["organization_id"], m.jobs.c.id == candidate["id"],
        )
        if candidate["attempts"] >= MAX_ATTEMPTS:
            await db.execute(selector.values(status="failed", lease_token=None, lease_until=None))
            return None
        token = uuid4()
        await db.execute(selector.values(status="running", attempts=candidate["attempts"] + 1,
                                         lease_token=token, lease_until=current + LEASE))
        return candidate | {"lease_token": token}


async def process_job(job):
    async with sessions()() as db, db.begin():
        org_id = job["organization_id"]
        ctx = Context(db, await organization(db, org_id), actor="scheduler")
        due = await get(db, m.dues, org_id, job["due_id"])
        guardian = await get(db, m.guardians, org_id, due["guardian_id"], lock=True)
        due = await get(db, m.dues, org_id, due["id"], lock=True)
        current = await get(db, m.jobs, org_id, job["id"], lock=True)
        if current["status"] != "running" or current["lease_token"] != job["lease_token"]:
            return
        kind = current["kind"]
        status = "done"
        if kind == "pause_expiry":
            if current["subject_id"]:
                claim = await get(db, m.claims, org_id, current["subject_id"])
                if claim["status"] == "not_found" and claim["pause_until"] and claim["pause_until"] <= now():
                    await ctx.log("claim_pause_expired", "due", due["id"], claim_id=str(claim["id"]))
        elif kind == "promise_check" and current["subject_id"]:
            promise = await get(db, m.promises, org_id, current["subject_id"], lock=True)
            if promise["status"] == "active" and promise["promised_date"] < local_now(ctx.org).date():
                change = "cancelled" if due["status"] == "paid" else "broken"
                await db.execute(update(m.promises).where(
                    m.promises.c.organization_id == org_id, m.promises.c.id == promise["id"],
                ).values(status=change))
                await ctx.log("promise_" + change, "due", due["id"], ptp_id=str(promise["id"]))
        elif kind in ("reminder", "callback"):
            learner = await get(db, m.learners, org_id, due["learner_id"])
            program = await get(db, m.programs, org_id, learner["program_id"])
            decision = await routing.recommend(ctx, due, guardian, program)
            if kind == "reminder" and decision["recommended_action"] == "LOW_COST_REMINDER":
                await routing.send_reminder(ctx, due, decision["rule_name"])
            elif kind == "callback" and decision["recommended_action"] == "AI_VOICE_CALL":
                await ctx.log("callback_ready", "due", due["id"], job_id=str(current["id"]))
            else:
                status = "cancelled"
        else:
            status = "failed"
        await db.execute(update(m.jobs).where(m.jobs.c.organization_id == org_id, m.jobs.c.id == current["id"])
                         .values(status=status, lease_token=None, lease_until=None))


async def tick():
    for _ in range(20):
        job = await lease_job()
        if job is None:
            return
        try:
            await process_job(job)
        except Exception:
            log.warning("Scheduled job %s failed and will retry after its lease", job["id"])


async def prune_request_counters():
    async with sessions()() as db, db.begin():
        await db.execute(delete(m.rate_limits).where(m.rate_limits.c.window_start < now() - timedelta(days=1)))


async def main():
    scheduler = AsyncIOScheduler(timezone="UTC")
    scheduler.add_job(tick, "interval", seconds=5, coalesce=True, max_instances=1, next_run_time=now())
    scheduler.add_job(prune_request_counters, "interval", hours=1, coalesce=True, max_instances=1)
    scheduler.start()
    try:
        await asyncio.Event().wait()
    finally:
        scheduler.shutdown(wait=False)
        await engine().dispose()


if __name__ == "__main__":
    asyncio.run(main())
