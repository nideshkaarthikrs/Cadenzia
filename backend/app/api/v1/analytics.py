from collections import Counter
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from app import models as m
from app.core import Context, dashboard_context, local_now, rows
from app.services.claims import PENDING

router = APIRouter(prefix="/analytics", tags=["analytics"])
Auth = Annotated[Context, Depends(dashboard_context)]


async def org_rows(ctx, table):
    return await rows(ctx.db, select(table).where(table.c.organization_id == ctx.org_id))


@router.get("/overview")
async def overview(ctx: Auth):
    payments = [item for item in await org_rows(ctx, m.payments) if item["status"] == "verified"]
    claims = await org_rows(ctx, m.claims)
    calls = [item for item in await org_rows(ctx, m.calls) if item["ended_at"] and item["identity_verified"]]
    events = await org_rows(ctx, m.audit)
    promises = await org_rows(ctx, m.promises)
    decisions = sorted(await org_rows(ctx, m.decisions), key=lambda item: item["created_at"])
    latest = {item["due_id"]: item for item in decisions}
    costs = (await ctx.policy())["channel_costs_paise"]
    messages = [item for item in await org_rows(ctx, m.communications) if item["channel"] == "reminder"]
    escalations = await org_rows(ctx, m.escalations)
    spent = costs["reminder"] * len(messages) + costs["voice_call"] * len(calls) + costs["human_review"] * len(escalations)
    resolved = {item["due_id"] for item in payments} & {item["id"] for item in await org_rows(ctx, m.dues) if item["status"] == "paid"}
    baseline = sum(item["fixed_voice_baseline_paise"] for item in latest.values())
    saved_claims = sum(item["auto_verified"] for item in claims)
    today = local_now(ctx.org).date()
    monday = today - timedelta(days=today.weekday())
    return {
        "verified_recovered_paise": sum(item["amount_paise"] for item in payments),
        "claims_auto_verified": saved_claims,
        "claims_pending_review": sum(item["status"] in PENDING for item in claims),
        "incorrect_reminders_prevented": len({item["entity_id"] for item in events if item["action"] == "reminder_prevented"}),
        "staff_hours_saved": (len(calls) * 6 + saved_claims * 15) / 60,
        "staff_hours_assumptions": {"minutes_per_manual_call": 6, "minutes_per_manual_claim_check": 15},
        "cost_per_verified_resolution_paise": {"routing": spent // len(resolved) if resolved else 0,
                                               "fixed_calling": baseline // len(resolved) if resolved else 0},
        "ptp": {"due_this_week": sum(monday <= item["promised_date"] < monday + timedelta(days=7) and item["status"] == "active" for item in promises),
                "kept": sum(item["status"] == "kept" for item in promises),
                "broken": sum(item["status"] == "broken" or (item["status"] == "active" and item["promised_date"] < today) for item in promises)},
        "is_seeded_data": ctx.org["is_seeded"],
    }


@router.get("/trend")
async def trend(ctx: Auth, days: Annotated[int, Query(ge=1, le=365)] = 30):
    local = local_now(ctx.org)
    points = {local.date() - timedelta(days=i): {"verified_paise": 0, "claims_verified": 0} for i in range(days - 1, -1, -1)}
    for event in await org_rows(ctx, m.audit):
        day = event["created_at"].astimezone(local.tzinfo).date()
        if day in points and event["action"] == "payment_verified":
            points[day]["verified_paise"] += event["details"]["amount_paise"]
        if day in points and event["action"] == "claim_verified":
            points[day]["claims_verified"] += 1
    return {"points": [{"date": day, **values} for day, values in points.items()]}


@router.get("/breakdown")
async def breakdown(ctx: Auth):
    groups = (
        ("escalated", {item["due_id"] for item in await org_rows(ctx, m.escalations) if item["status"] in ("open", "in_review")}),
        ("in_review", {item["due_id"] for item in await org_rows(ctx, m.claims) if item["status"] in PENDING}),
        ("plan_agreed", {item["due_id"] for item in await org_rows(ctx, m.promises) if item["status"] == "active"}),
    )
    counts = Counter()
    for item in await org_rows(ctx, m.dues):
        outcome = "verified_paid" if item["status"] == "paid" else next((name for name, ids in groups if item["id"] in ids), "open")
        counts[outcome] += 1
    return {"slices": [{"outcome": outcome, "count": counts[outcome]}
                       for outcome in ("verified_paid", "plan_agreed", "in_review", "escalated", "open")]}


@router.get("/feed")
async def feed(ctx: Auth, limit: Annotated[int, Query(ge=1, le=100)] = 20):
    labels = {
        "payment_verified": ("verified", "Payment verified"),
        "claim_paused": ("paused", "Reminders paused for claim review"),
        "escalated": ("escalated", "Sent to accounts team"),
        "ptp_created": ("ptp", "Promise to pay recorded"),
        "reminder_prevented": ("reminder_prevented", "Reminder prevented"),
    }
    result = await rows(ctx.db, select(m.audit).where(
        m.audit.c.organization_id == ctx.org_id, m.audit.c.entity_type == "due", m.audit.c.action.in_(labels),
    ).order_by(m.audit.c.created_at.desc(), m.audit.c.id).limit(limit))
    return {"items": [{"id": item["id"], "kind": labels[item["action"]][0], "message": labels[item["action"]][1],
                       "due_id": item["entity_id"], "created_at": item["created_at"]} for item in result]}
