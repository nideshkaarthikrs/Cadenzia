import csv
import io
import random
from typing import Literal

from fastapi import APIRouter, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse, Response
from pydantic import Field
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from starlette.datastructures import UploadFile

from app import models as m, schemas as s
from app.api.v1.analytics import org_rows
from app.api.v1.dashboard import Auth, Page, PageSize
from app.core import ApiError, add, get, local_now, one, pagination, rows
from app.services import routing
from app.services.csv_io import import_csv, spreadsheet_text

router = APIRouter(tags=["operations"])
CSV_UPLOAD = {"requestBody": {"required": True, "content": {"multipart/form-data": {
    "schema": {"type": "object", "required": ["file"], "properties": {
        "file": {"type": "string", "format": "binary", "description": "UTF-8 CSV file"},
    }},
}}}}


class FrequencyCaps(s.Body):
    calls_per_day: int = Field(ge=0, le=10)
    calls_per_week: int = Field(ge=0, le=50)
    messages_per_day: int = Field(ge=0, le=10)


class Costs(s.Body):
    reminder: int = Field(ge=0, le=10**8)
    voice_call: int = Field(ge=0, le=10**8)
    human_review: int = Field(ge=0, le=10**8)


class Policy(s.Body):
    max_ptp_days: int = Field(ge=1, le=365)
    max_instalment_parts: int = Field(ge=2, le=24)
    min_amount_for_instalments_paise: s.Paise
    allow_discount_by_ai: bool
    max_late_fee_waiver_paise: int = Field(ge=0, le=10**12)
    max_deferral_days: int = Field(ge=0, le=365)
    hold_on_open_high_priority_complaint: bool
    auto_reconcile_exact_match: bool
    auto_match_tolerance_paise: int = Field(ge=0, le=10**9)
    always_human_request_types: list[Literal["refund", "cancellation", "scholarship_change", "dispute"]]
    frequency_caps: FrequencyCaps
    channel_costs_paise: Costs


@router.put("/policies")
async def save_policy(ctx: Auth, body: Policy):
    settings = body.model_dump(mode="json")
    required = {"refund", "cancellation", "scholarship_change", "dispute"}
    if not required.issubset(body.always_human_request_types) or body.max_instalment_parts > body.max_ptp_days:
        raise ApiError(422, "INVALID_POLICY", "Keep human-only request types and allow one day per instalment")
    statement = insert(m.policies).values(organization_id=ctx.org_id, settings=settings)
    await ctx.db.execute(statement.on_conflict_do_update(index_elements=["organization_id"], set_={"settings": settings}))
    await ctx.db.execute(update(m.orgs).where(m.orgs.c.id == ctx.org_id).values(frequency_caps=settings["frequency_caps"]))
    await ctx.log("policy_updated", "organization", ctx.org_id)
    return settings



async def receive_csv(request, ctx, kind, dry_run):
    media_type = request.headers.get("content-type", "").partition(";")[0].strip().lower()
    if media_type != "multipart/form-data":
        raise ApiError(415, "UNSUPPORTED_FILE_TYPE", "Send a CSV using multipart/form-data")
    async with request.form(max_files=1, max_fields=0) as form:
        file = form.get("file")
        if not isinstance(file, UploadFile):
            raise ApiError(422, "MISSING_FILE", "Send the CSV in the file field")
        return await import_csv(ctx, file, kind, dry_run)


@router.post("/imports/dues", openapi_extra=CSV_UPLOAD)
async def import_dues(request: Request, ctx: Auth, dry_run: bool = False):
    return await receive_csv(request, ctx, "dues", dry_run)


@router.post("/imports/transactions", openapi_extra=CSV_UPLOAD)
async def import_transactions(request: Request, ctx: Auth, dry_run: bool = False):
    return await receive_csv(request, ctx, "transactions", dry_run)


@router.get("/exports/ledger")
async def ledger(ctx: Auth, format: Literal["csv", "json"] = "json"):
    items = await rows(ctx.db, select(m.dues.c.id.label("due_id"), m.dues.c.amount_paise,
                                    m.dues.c.paid_paise, m.dues.c.status, m.dues.c.due_date,
                                    m.dues.c.instalment_label).where(
        m.dues.c.organization_id == ctx.org_id,
    ).order_by(m.dues.c.due_date, m.dues.c.id))
    if format == "json":
        return JSONResponse(jsonable_encoder({"items": items, "is_seeded_data": ctx.org["is_seeded"]}),
                            headers={"Content-Disposition": 'attachment; filename="ledger.json"'})
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=["due_id", "amount_paise", "paid_paise", "status", "due_date", "instalment_label"])
    writer.writeheader()
    for item in items:
        label = item["instalment_label"]
        writer.writerow(item | {"instalment_label": spreadsheet_text(label)})
    return Response(buffer.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="ledger.csv"'})


@router.get("/audit")
async def get_audit(ctx: Auth, page: Page = 1, page_size: PageSize = 20, sort: str = "created_at", order: str = "desc"):
    items = await org_rows(ctx, m.audit)
    for item in items:
        item.pop("organization_id")
    return pagination(items, page, page_size, sort, order, {"created_at", "actor_type", "action", "entity_type"})


@router.get("/jobs")
async def get_jobs(ctx: Auth, status: str = "", page: Page = 1, page_size: PageSize = 20,
                   sort: str = "run_at", order: str = "asc"):
    items = [item for item in await org_rows(ctx, m.jobs) if not status or item["status"] in status.split(",")]
    for item in items:
        item.pop("organization_id")
    return pagination(items, page, page_size, sort, order, {"run_at", "status", "kind", "created_at"})


def metrics():
    return {"total_cost_paise": 0, "verified_resolutions": 0, "cost_per_verified_resolution_paise": 0,
            "reminders_to_already_paid": 0, "human_tasks": 0}


@router.post("/benchmark/run")
async def run_benchmark(ctx: Auth):
    fixed, routed = metrics(), metrics()
    policy = await ctx.policy()
    costs = policy["channel_costs_paise"]
    today = local_now(ctx.org).date()
    for due in sorted(await org_rows(ctx, m.dues), key=lambda item: item["id"]):
        if due["status"] == "written_off":
            continue
        rng = random.Random(due["id"].int)
        response = rng.random()
        days = (today - due["due_date"]).days
        attempts = int(days >= 3) + int(days >= 7)
        fixed["total_cost_paise"] += attempts * costs["voice_call"]
        if due["status"] == "paid":
            fixed["reminders_to_already_paid"] += attempts
        elif attempts:
            fixed["verified_resolutions"] += int(response < (0.35 if attempts == 1 else 0.55))
        guardian = await get(ctx.db, m.guardians, ctx.org_id, due["guardian_id"])
        learner = await get(ctx.db, m.learners, ctx.org_id, due["learner_id"])
        program = await get(ctx.db, m.programs, ctx.org_id, learner["program_id"])
        decision = await routing.recommend(ctx, due, guardian, program)
        action = decision["recommended_action"]
        routed["total_cost_paise"] += decision["estimated_cost_paise"]
        routed["human_tasks"] += int(action == "HUMAN_ESCALATION")
        routed["verified_resolutions"] += int(response < {"LOW_COST_REMINDER": 0.35, "AI_VOICE_CALL": 0.55}.get(action, 0))
    for result in (fixed, routed):
        if result["verified_resolutions"]:
            result["cost_per_verified_resolution_paise"] = result["total_cost_paise"] // result["verified_resolutions"]
    output = {"fixed_calling": fixed, "routing": routed, "is_simulated": True}
    await add(ctx.db, m.benchmarks, organization_id=ctx.org_id, metrics=output)
    await ctx.log("benchmark_run", "organization", ctx.org_id)
    return output


@router.get("/benchmark/latest")
async def latest_benchmark(ctx: Auth):
    item = await one(ctx.db, select(m.benchmarks).where(m.benchmarks.c.organization_id == ctx.org_id)
                     .order_by(m.benchmarks.c.created_at.desc(), m.benchmarks.c.id).limit(1))
    if item is None:
        raise ApiError(404, "NOT_FOUND", "Run a benchmark first")
    return item["metrics"]
