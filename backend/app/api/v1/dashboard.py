from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, update

from app import models as m, schemas as s
from app.api.v1.voice_tools import account_flags, claim_response, flags_for
from app.core import ApiError, Context, dashboard_context, get, local_now, pagination, rows
from app.services import claims, payments, routing
from app.services.routing_snapshot import load_snapshot

router = APIRouter(tags=["dashboard"])
Auth = Annotated[Context, Depends(dashboard_context)]
Page = Annotated[int, Query(ge=1)]
PageSize = Annotated[int, Query(ge=1, le=100)]


async def due_row(ctx, due, recalculate=False):
    learner = await get(ctx.db, m.learners, ctx.org_id, due["learner_id"])
    program = await get(ctx.db, m.programs, ctx.org_id, learner["program_id"])
    guardian = await get(ctx.db, m.guardians, ctx.org_id, due["guardian_id"])
    latest = await routing.related(ctx, m.decisions, due["id"])
    recommendation = latest[0] if latest and not recalculate else await routing.recommend(ctx, due, guardian, program)
    pause, until = await routing.hold(ctx, due)
    if guardian["opted_out"]:
        pause, until = "opt_out", None
    if (pause or due["status"] == "paid") and latest and not recalculate:
        recommendation = await routing.recommend(ctx, due, guardian, program)
    return format_due(due, learner, guardian, program, recommendation, pause, until,
                      local_now(ctx.org).date(), await account_flags(ctx, due))


def format_due(due, learner, guardian, program, recommendation, pause, until, today, flags):
    phone = guardian["phone"] or ""
    masked = f"{phone[:2]}{'X' * (len(phone) - 4)}{phone[-2:]}" if len(phone) >= 6 else "X" * len(phone)
    return {
        **{key: due[key] for key in ("id", "instalment_label", "amount_paise", "paid_paise", "due_date", "status", "last_contacted_at")},
        **{key: recommendation[key] for key in ("recommended_action", "rationale", "estimated_cost_paise", "priority_score")},
        "learner_name": learner["name"], "program_name": program["name"], "guardian_name": guardian["name"],
        "guardian_phone_masked": masked,
        "preferred_language": guardian["preferred_language"],
        "days_overdue": max(0, (today - due["due_date"]).days),
        "reminders_paused": bool(pause), "pause_reason": pause, "pause_until": until, "flags": flags,
    }


def org_response(org):
    return {key: org[key] for key in ("id", "name", "org_type", "timezone", "demo_override_active")} | {
        "calling_window": {"start": org["window_start"].strftime("%H:%M"), "end": org["window_end"].strftime("%H:%M")},
    }


@router.get("/orgs/current")
async def current_org(ctx: Auth):
    return org_response(ctx.org)


@router.post("/orgs/current/demo-override")
async def demo_override(body: s.Override, ctx: Auth):
    if not ctx.org["is_seeded"]:
        raise ApiError(403, "DEMO_ONLY", "Calling-window overrides are limited to synthetic demo data")
    await ctx.db.execute(update(m.orgs).where(m.orgs.c.id == ctx.org_id).values(demo_override_active=body.active))
    await ctx.log("demo_override_changed", "organization", ctx.org_id, active=body.active)
    return org_response(ctx.org | {"demo_override_active": body.active})


@router.get("/policies")
async def current_policy(ctx: Auth):
    return await ctx.policy()


@router.get("/dues")
async def list_dues(ctx: Auth, status: str = "", action: str = "", paused: bool | None = None,
                    search: str = "", page: Page = 1, page_size: PageSize = 20,
                    sort: str = "priority_score", order: str = "desc"):
    query = select(m.dues).where(m.dues.c.organization_id == ctx.org_id)
    if status:
        query = query.where(m.dues.c.status.in_(status.split(",")))
    if search:
        pattern = f"%{search}%"
        query = query.join(m.guardians, m.guardians.c.id == m.dues.c.guardian_id).join(
            m.learners, m.learners.c.id == m.dues.c.learner_id,
        ).join(m.programs, m.programs.c.id == m.learners.c.program_id).where(
            m.guardians.c.organization_id == ctx.org_id, m.learners.c.organization_id == ctx.org_id,
            m.programs.c.organization_id == ctx.org_id,
            m.guardians.c.name.ilike(pattern) | m.learners.c.name.ilike(pattern) | m.programs.c.name.ilike(pattern),
        )
    fields = {"id", "learner_name", "guardian_name", "program_name", "amount_paise", "paid_paise", "due_date", "days_overdue",
              "status", "priority_score", "recommended_action", "estimated_cost_paise", "last_contacted_at"}
    dues = await rows(ctx.db, query)
    if not dues:
        return pagination([], page, page_size, sort, order, fields)
    snapshot = await load_snapshot(ctx, dues)
    items = []
    for due in dues:
        learner = snapshot.learners[due["learner_id"]]
        guardian = snapshot.guardians[due["guardian_id"]]
        program = snapshot.programs[learner["program_id"]]
        recommendation = snapshot.recommendation(due)
        pause, until = ("opt_out", None) if guardian["opted_out"] else snapshot.hold(due)
        if action and recommendation["recommended_action"] not in action.split(","):
            continue
        if paused is not None and bool(pause) != paused:
            continue
        flags = flags_for(snapshot.related_records(due), snapshot.group(m.promises, due["id"]),
                          snapshot.group(m.claims, due["id"]))
        items.append(format_due(due, learner, guardian, program, recommendation, pause, until,
                                snapshot.local.date(), flags))
    return pagination(items, page, page_size, sort, order, fields)


@router.get("/dues/{due_id}")
async def due_detail(due_id: UUID, ctx: Auth):
    due = await get(ctx.db, m.dues, ctx.org_id, due_id)
    timeline = []
    groups = (
        (m.decisions, "decision", "recommended_action", "rationale", "system"),
        (m.communications, "message", "channel", "message", "system"),
        (m.calls, "call", "mode", "outcome_code", "ai_agent"),
        (m.claims, "claim", "status", "claimed_method", "user"),
        (m.payments, "payment", "status", "provider", "system"),
        (m.promises, "ptp", "status", "promised_date", "system"),
        (m.escalations, "escalation", "reason_code", "summary", "user"),
    )
    for table, kind, title, detail, actor in groups:
        timeline.extend({"id": item["id"], "kind": kind, "title": item[title], "detail": str(item[detail] or ""),
                         "actor_type": actor, "created_at": item["created_at"]}
                        for item in await routing.related(ctx, table, due_id))
    for event in await rows(ctx.db, select(m.audit).where(m.audit.c.organization_id == ctx.org_id, m.audit.c.entity_id == due_id)):
        timeline.append({"id": event["id"], "kind": "pause" if event["action"] == "claim_paused" else "audit",
                         "title": event["action"].replace("_", " "), "detail": "", "actor_type": event["actor_type"],
                         "created_at": event["created_at"]})
    records = await routing.learner_records(ctx, due)
    return {"due": await due_row(ctx, due), "learner_records": records,
            "timeline": sorted(timeline, key=lambda item: (item["created_at"], item["id"]), reverse=True)}


@router.post("/router/run")
async def route_dues(ctx: Auth):
    return await routing.run_router(ctx)


@router.post("/dues/{due_id}/claims")
async def submit_claim(due_id: UUID, body: s.Claim, ctx: Auth):
    due = await get(ctx.db, m.dues, ctx.org_id, due_id, lock=True)
    return claim_response(await claims.verify(ctx, due, body))


@router.post("/dues/{due_id}/payment-link")
async def create_link(due_id: UUID, body: s.Link, ctx: Auth):
    due = await get(ctx.db, m.dues, ctx.org_id, due_id, lock=True)
    return await payments.create_dashboard_link(ctx, due, body.amount_paise)


@router.post("/payments/mock/{payment_id}/simulate")
async def mock_payment(payment_id: UUID, ctx: Auth):
    due = await payments.simulate(ctx, payment_id)
    return {"status": "verified", "due": await due_row(ctx, due, recalculate=True)}


async def names(ctx, due):
    learner = await get(ctx.db, m.learners, ctx.org_id, due["learner_id"])
    guardian = await get(ctx.db, m.guardians, ctx.org_id, due["guardian_id"])
    return {"guardian_name": guardian["name"], "learner_name": learner["name"]}


async def claim_row(ctx, claim, due=None):
    due = due or await get(ctx.db, m.dues, ctx.org_id, claim["due_id"])
    query = select(m.transactions.c.id.label("transaction_id"), m.transactions.c.reference_id, m.transactions.c.amount_paise,
                   m.transactions.c.txn_date, m.transactions.c.payer_name, m.transactions.c.source,
                   m.candidates.c.score, m.candidates.c.breakdown).join(
        m.candidates, m.candidates.c.transaction_id == m.transactions.c.id,
    ).where(m.candidates.c.organization_id == ctx.org_id, m.transactions.c.organization_id == ctx.org_id,
            m.candidates.c.claim_id == claim["id"]).order_by(m.candidates.c.score.desc(), m.transactions.c.id)
    fields = ("id", "due_id", "claimed_amount_paise", "claimed_reference", "claimed_date", "claimed_method",
              "status", "confidence_score", "created_at")
    return {key: claim[key] for key in fields} | await names(ctx, due) | {"candidates": await rows(ctx.db, query)}


@router.get("/claims")
async def list_claims(ctx: Auth, status: str = "probable,not_found", page: Page = 1, page_size: PageSize = 20,
                      sort: str = "created_at", order: str = "desc"):
    query = select(m.claims).where(m.claims.c.organization_id == ctx.org_id)
    if status:
        query = query.where(m.claims.c.status.in_(status.split(",")))
    items = [await claim_row(ctx, claim) for claim in await rows(ctx.db, query)]
    return pagination(items, page, page_size, sort, order, {"created_at", "confidence_score", "status", "claimed_amount_paise"})


@router.post("/claims/{claim_id}/approve")
async def approve(claim_id: UUID, body: s.Approve, ctx: Auth):
    claim, due = await claims.review(ctx, claim_id, body.transaction_id, body.notes)
    return {"claim": await claim_row(ctx, claim, due), "due": await due_row(ctx, due, recalculate=True)}


@router.post("/claims/{claim_id}/reject")
async def reject(claim_id: UUID, body: s.Notes, ctx: Auth):
    claim, due = await claims.review(ctx, claim_id, None, body.notes)
    return {"claim": await claim_row(ctx, claim, due), "due": await due_row(ctx, due, recalculate=True)}


async def escalation_row(ctx, item):
    due = await get(ctx.db, m.dues, ctx.org_id, item["due_id"])
    return {key: item[key] for key in ("id", "due_id", "reason_code", "summary", "priority", "status", "call_id", "created_at")} | await names(ctx, due)


@router.get("/escalations")
async def list_escalations(ctx: Auth, status: str = "open,in_review", page: Page = 1, page_size: PageSize = 20,
                           sort: str = "created_at", order: str = "desc"):
    query = select(m.escalations).where(m.escalations.c.organization_id == ctx.org_id)
    if status:
        query = query.where(m.escalations.c.status.in_(status.split(",")))
    items = [await escalation_row(ctx, item) for item in await rows(ctx.db, query)]
    return pagination(items, page, page_size, sort, order, {"created_at", "status", "priority"})


@router.post("/escalations/{escalation_id}/resolve")
async def resolve(escalation_id: UUID, body: s.Resolve, ctx: Auth):
    item = await get(ctx.db, m.escalations, ctx.org_id, escalation_id)
    due = await get(ctx.db, m.dues, ctx.org_id, item["due_id"], lock=True)
    item = await get(ctx.db, m.escalations, ctx.org_id, escalation_id, lock=True)
    if item["status"] == "resolved":
        return await escalation_row(ctx, item)
    await ctx.db.execute(update(m.escalations).where(
        m.escalations.c.organization_id == ctx.org_id, m.escalations.c.id == escalation_id,
    ).values(status="resolved", notes=body.notes))
    if body.resume_reminders and not any(other["status"] in ("open", "in_review") for other in await routing.related(ctx, m.escalations, due["id"])):
        if item["reason_code"] == "complaint_hold":
            await ctx.db.execute(update(m.records).where(
                m.records.c.organization_id == ctx.org_id, m.records.c.learner_id == due["learner_id"],
                m.records.c.record_type == "complaint", m.records.c.priority == "high", m.records.c.status == "open",
            ).values(status="resolved"))
        if due["pause_reason"] in {"complaint_hold", "escalation", "dispute", "hardship"}:
            await claims.update_due(ctx, due["id"], pause_reason=None, pause_until=None)
    await ctx.log("escalation_resolved", "due", due["id"], escalation_id=str(escalation_id), resume_reminders=body.resume_reminders)
    return await escalation_row(ctx, item | {"status": "resolved"})
