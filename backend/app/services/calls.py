from fastapi.encoders import jsonable_encoder
from sqlalchemy import update

from app import models as m
from app.core import ApiError, add, get, now
from app.services.claims import update_due
from app.services.routing import compliance


async def create_call(ctx, due_id, mode):
    """Reserve a call in a short DB transaction before requesting a provider token."""
    if mode not in ("mock", "live"):
        raise ApiError(422, "INVALID_MODE", "Unsupported call mode")
    due = await get(ctx.db, m.dues, ctx.org_id, due_id)
    guardian = await get(ctx.db, m.guardians, ctx.org_id, due["guardian_id"], lock=True)
    due = await get(ctx.db, m.dues, ctx.org_id, due_id, lock=True)
    # The synthetic complaint scenario can open a browser conversation before its hold is recorded.
    summary = await compliance(ctx, due, guardian, "voice", allow_demo_complaint=ctx.org["is_seeded"])
    if due["status"] not in ("open", "partially_paid") or not all(item["passed"] for item in summary):
        raise ApiError(409, "BLOCKED_BY_COMPLIANCE", "Call is blocked by collection compliance")
    call = await add(ctx.db, m.calls, organization_id=ctx.org_id, due_id=due_id,
                     guardian_id=guardian["id"], mode=mode)
    await update_due(ctx, due_id, last_contacted_at=now())
    await ctx.log("call_started", "due", due_id, call_id=str(call["id"]), mode=mode, compliance=summary)
    return call


async def end_call(ctx, call_id, duration_seconds, language_detected, transcript, outcome_code):
    call = await get(ctx.db, m.calls, ctx.org_id, call_id, lock=True)
    if call["ended_at"] is None:
        await ctx.db.execute(update(m.calls).where(
            m.calls.c.organization_id == ctx.org_id, m.calls.c.id == call_id,
        ).values(ended_at=now(), duration_seconds=duration_seconds, language_detected=language_detected,
                  transcript=jsonable_encoder(transcript), outcome_code=outcome_code))
        await ctx.log("call_ended", "due", call["due_id"], call_id=str(call_id), outcome_code=outcome_code)
    return {"ok": True}
