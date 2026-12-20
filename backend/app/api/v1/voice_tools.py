import hashlib
import json
from datetime import date, datetime, time, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, Header
from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError
from sqlalchemy import func, select, update

from app import models as m, schemas as s
from app.core import ApiError, Context, add, dashboard_context, enforce_rate_limit, get, local_now, matches_secret, now, one, organization, rows
from app.db import db_session, settings
from app.policies.engine import evaluate
from app.services import claims, payments, routing

router = APIRouter(prefix="/voice", tags=["voice tools"])


def response(category, result=None, error=None):
    return {"ok": error is None, "say_category": category, "result": result or {}, "error": error}


def failure(category, code, message, result=None):
    return response(category, result, {"code": code, "message": message})


def claim_response(claim):
    categories = {"verified": "CLAIM_VERIFIED", "probable": "CLAIM_PROBABLE_REVIEW", "not_found": "CLAIM_NOT_FOUND_REVIEW"}
    result = {"claim_id": claim["id"], "status": claim["status"], "confidence_score": claim["confidence_score"]}
    if claim["pause_until"] is not None:
        result["pause_until"] = claim["pause_until"]
    return response(categories[claim["status"]], result)


async def identity(ctx, due, call, args):
    remaining = 2 - call["identity_attempts"]
    if call["identity_verified"]:
        return response("IDENTITY_OK", {"verified": True, "attempts_left": remaining})
    guardian = await get(ctx.db, m.guardians, ctx.org_id, due["guardian_id"])
    learner = await get(ctx.db, m.learners, ctx.org_id, due["learner_id"])
    answer = args.dob_or_phone_last4
    phone = guardian["phone"] or ""
    dob = learner["dob"]
    verified = remaining > 0 and " ".join(learner["name"].casefold().split()) == " ".join(args.learner_name.casefold().split()) and (
        (len(phone) >= 4 and matches_secret(phone[-4:], answer))
        or (dob is not None and dob < local_now(ctx.org).date() and matches_secret(dob.isoformat(), answer))
    )
    if remaining:
        await ctx.db.execute(update(m.calls).where(
            m.calls.c.organization_id == ctx.org_id, m.calls.c.id == call["id"],
        ).values(identity_verified=verified, identity_attempts=call["identity_attempts"] + 1))
        remaining -= 1
    result = {"verified": verified, "attempts_left": remaining}
    return response("IDENTITY_OK", result) if verified else failure("IDENTITY_FAILED", "IDENTITY_MISMATCH", "Identity could not be verified", result)


async def evaluate_action(ctx, due, call, args):
    learner = await get(ctx.db, m.learners, ctx.org_id, due["learner_id"])
    program = await get(ctx.db, m.programs, ctx.org_id, learner["program_id"])
    records = await routing.learner_records(ctx, due)
    today = local_now(ctx.org).date()
    deferred = any(record["record_type"] == "deferral_request" and record["status"] == "accepted"
                   and program["term_start"] <= record["created_at"].astimezone(local_now(ctx.org).tzinfo).date() <= program["term_end"]
                   for record in records)
    category, parts, explanation = evaluate(await ctx.policy(), due, routing.complaint(records), deferred, args, today)
    terms = None
    human = category in ("POLICY_ESCALATE", "COMPLAINT_HOLD") or (category == "POLICY_DENIED" and args.requested_action == "discount")
    if parts:
        option = await add(ctx.db, m.options, organization_id=ctx.org_id, call_id=call["id"],
                           due_id=due["id"], kind=args.requested_action, terms=parts)
        terms = {"option_id": option["id"], "parts": parts}
    if category in ("COMPLAINT_HOLD", "POLICY_ESCALATE"):
        reason = "complaint_hold" if category == "COMPLAINT_HOLD" else "refund" if args.requested_action == "refund" else "policy_exception"
        await routing.escalate(ctx, due, reason, explanation, call["id"])
    return response(category, {"allowed": category == "POLICY_OFFER", "approved_terms": terms,
                               "hold_triggered": category == "COMPLAINT_HOLD", "requires_human_escalation": human,
                               "explanation_for_customer": explanation})


async def make_promise(ctx, due, amount, promised_date):
    promise = await add(ctx.db, m.promises, organization_id=ctx.org_id, due_id=due["id"],
                        amount_paise=amount, promised_date=promised_date, status="active")
    local_timezone = local_now(ctx.org).tzinfo
    await add(ctx.db, m.jobs, organization_id=ctx.org_id, due_id=due["id"], kind="reminder", status="pending",
              subject_id=promise["id"], run_at=datetime.combine(promised_date, ctx.org["window_start"], local_timezone))
    await add(ctx.db, m.jobs, organization_id=ctx.org_id, due_id=due["id"], kind="promise_check", status="pending",
              subject_id=promise["id"], run_at=datetime.combine(promised_date + timedelta(days=1), time.min, local_timezone))
    await ctx.log("ptp_created", "due", due["id"], ptp_id=str(promise["id"]), amount_paise=amount)
    return {"ptp_id": promise["id"], "amount_paise": amount, "promised_date": promised_date}


async def accept(ctx, due, call, args):
    option = await get(ctx.db, m.options, ctx.org_id, args.option_id, lock=True)
    if option["due_id"] != due["id"] or option["call_id"] != call["id"] or option["accepted_at"]:
        raise ApiError(409, "OPTION_UNAVAILABLE", "Payment option is unavailable")
    terms = option["terms"]
    today = local_now(ctx.org).date()
    policy = await ctx.policy()
    if (sum(term["amount_paise"] for term in terms) != due["amount_paise"] - due["paid_paise"]
        or any(date.fromisoformat(term["due_date"]) < today for term in terms)
        or (policy["hold_on_open_high_priority_complaint"] and routing.complaint(await routing.learner_records(ctx, due)))
        or any(p["status"] == "active" for p in await routing.related(ctx, m.promises, due["id"]))):
        raise ApiError(409, "OPTION_UNAVAILABLE", "The balance or policy has changed")
    if option["kind"] == "deferral":
        learner = await get(ctx.db, m.learners, ctx.org_id, due["learner_id"], lock=True)
        program = await get(ctx.db, m.programs, ctx.org_id, learner["program_id"])
        if any(r["record_type"] == "deferral_request" and r["status"] == "accepted"
               and program["term_start"] <= r["created_at"].astimezone(local_now(ctx.org).tzinfo).date() <= program["term_end"]
               for r in await routing.learner_records(ctx, due)):
            raise ApiError(409, "OPTION_UNAVAILABLE", "Deferral is already used this term")
        await add(ctx.db, m.records, organization_id=ctx.org_id, learner_id=due["learner_id"], record_type="deferral_request",
                  status="accepted", priority="normal", summary="Deferral accepted")
    result = [await make_promise(ctx, due, term["amount_paise"], date.fromisoformat(term["due_date"])) for term in terms]
    await ctx.db.execute(update(m.options).where(m.options.c.organization_id == ctx.org_id, m.options.c.id == option["id"]).values(accepted_at=now()))
    return response("PTP_CONFIRMED", {"promises": result})


async def execute(name, ctx, due, call, args):
    if name == "verify_guardian_identity":
        return await identity(ctx, due, call, args)
    if name == "get_account_context":
        learner = await get(ctx.db, m.learners, ctx.org_id, due["learner_id"])
        program = await get(ctx.db, m.programs, ctx.org_id, learner["program_id"])
        policy = await ctx.policy()
        other = await rows(ctx.db, select(m.dues).where(
            m.dues.c.organization_id == ctx.org_id, m.dues.c.learner_id == due["learner_id"],
        ).order_by(m.dues.c.due_date))
        flags = await account_flags(ctx, due)
        return response("ACCOUNT_SUMMARY", {
            "learner_name": learner["name"], "program_name": program["name"], "flags": flags,
            "dues": [{"due_id": item["id"], **{key: item[key] for key in ("instalment_label", "amount_paise", "paid_paise", "due_date")}} for item in other],
            "policy_summary": {"instalments_allowed": due["amount_paise"] - due["paid_paise"] >= policy["min_amount_for_instalments_paise"],
                               "max_instalment_parts": policy["max_instalment_parts"], "max_ptp_days": policy["max_ptp_days"],
                               "deferral_allowed": policy["max_deferral_days"] > 0},
        })
    if name == "verify_payment_claim":
        return claim_response(await claims.verify(ctx, due, args))
    if name == "evaluate_policy_action":
        return await evaluate_action(ctx, due, call, args)
    if name == "accept_policy_option":
        return await accept(ctx, due, call, args)
    if name == "record_promise_to_pay":
        today = local_now(ctx.org).date()
        policy = await ctx.policy()
        available = due["amount_paise"] - due["paid_paise"] - sum(
            item["amount_paise"] for item in await routing.related(ctx, m.promises, due["id"]) if item["status"] == "active"
        )
        if not today <= args.promised_date <= today + timedelta(days=policy["max_ptp_days"]) or args.promised_amount_paise > available:
            return failure("PTP_INVALID", "PTP_OUTSIDE_POLICY", "Promise exceeds the policy limit")
        promise = await make_promise(ctx, due, args.promised_amount_paise, args.promised_date)
        return response("PTP_CONFIRMED", {"ptp_id": promise["ptp_id"]})
    if name == "create_payment_link":
        link = await payments.create_link(ctx, due, args.amount_paise)
        return response("LINK_SENT", {key: link[key] for key in ("payment_id", "url", "is_simulated")})
    if name == "create_escalation":
        item = await routing.escalate(ctx, due, args.reason_code, args.summary, call["id"])
        pause, _ = await routing.hold(ctx, due | {"pause_reason": None, "pause_until": None})
        return response("ESCALATED", {"escalation_id": item["id"], "pause_reason": pause or (
            args.reason_code if args.reason_code in ("complaint_hold", "dispute", "hardship") else "escalation"
        )})
    if args.disposition in ("opt_out", "wrong_number"):
        values = {"opted_out": True} if args.disposition == "opt_out" else {"voice_consent_at": None, "message_consent_at": None}
        await ctx.db.execute(update(m.guardians).where(
            m.guardians.c.organization_id == ctx.org_id, m.guardians.c.id == due["guardian_id"],
        ).values(**values))
    elif args.disposition == "call_back_later":
        if args.callback_at is None or args.callback_at <= now():
            raise ApiError(422, "INVALID_CALLBACK", "Choose a future callback time")
        await routing.schedule_callback(ctx, due, args.callback_at)
    await ctx.log("disposition_saved", "due", due["id"], disposition=args.disposition)
    return response("DISPOSITION_SAVED", {"saved": True})


async def account_flags(ctx, due):
    records = await routing.learner_records(ctx, due)
    promises = await routing.related(ctx, m.promises, due["id"])
    pending = await claims.pending_claims(ctx, due["id"])
    return flags_for(records, promises, pending)


def flags_for(records, promises, pending):
    flags = []
    if any(r["record_type"] == "scholarship" for r in records):
        flags.append("scholarship")
    if any(r["record_type"] == "complaint" and r["status"] == "open" for r in records):
        flags.append("open_complaint")
    if any(r["record_type"] == "refund_request" and r["status"] in ("open", "pending") for r in records):
        flags.append("refund_pending")
    if any(r["status"] == "active" for r in promises):
        flags.append("ptp_active")
    if pending:
        flags.append("claim_pending")
    return flags


TOOLS = {
    "verify_guardian_identity": s.Identity, "get_account_context": s.Tool, "verify_payment_claim": s.ToolClaim,
    "evaluate_policy_action": s.PolicyRequest, "accept_policy_option": s.Accept, "record_promise_to_pay": s.Promise,
    "create_payment_link": s.ToolLink, "create_escalation": s.Escalation, "record_disposition": s.Disposition,
}


@router.post("/tools/{tool_name}")
async def invoke(
    tool_name: str, body: dict, db=Depends(db_session, scope="function"),
    secret: str = Header(default="", alias="X-Tool-Secret"), demo: str = Header(default="", alias="X-Demo-Key"),
    org_header: UUID | None = Header(default=None, alias="X-Org-Id"),
    idempotency: str | None = Header(default=None, alias="X-Idempotency-Key", max_length=200),
):
    trusted = matches_secret(settings().voice_tool_secret, secret)
    if not trusted and (secret or org_header is None or not matches_secret(settings().demo_access_key, demo)):
        raise ApiError(401, "UNAUTHORIZED_TOOL", "Tool authentication failed")
    if tool_name not in TOOLS:
        raise ApiError(404, "UNKNOWN_TOOL", "Unknown voice tool")
    try:
        args = TOOLS[tool_name].model_validate(body)
    except ValidationError:
        raise ApiError(422, "INVALID_ARGUMENTS", "Invalid tool arguments") from None
    query = select(m.calls).where(m.calls.c.id == args.call_id, m.calls.c.due_id == args.due_id)
    if not trusted:
        query = query.where(m.calls.c.organization_id == org_header, m.calls.c.mode == "mock")
    call = await one(db, query.with_for_update())
    if call is None:
        raise ApiError(404, "NOT_FOUND", "Call or due not found")
    await enforce_rate_limit(db, f"voice:{call['id']}", 120)
    ctx = Context(db, await organization(db, call["organization_id"]), call["id"], "ai_agent")
    if tool_name == "record_disposition":
        await get(db, m.guardians, ctx.org_id, call["guardian_id"], lock=True)
    due = await get(db, m.dues, ctx.org_id, call["due_id"], lock=True)
    normalized = args.model_dump(mode="json")
    if tool_name == "verify_payment_claim":
        normalized["reference_hint"] = claims.reference(normalized.get("reference_hint"))
        normalized["method"] = normalized["method"].casefold()
    if tool_name == "verify_guardian_identity":
        normalized["learner_name"] = " ".join(normalized["learner_name"].casefold().split())
    fingerprint = hashlib.sha256(json.dumps(normalized, sort_keys=True).encode()).hexdigest()
    key = f"client:{idempotency}" if idempotency and not trusted else f"args:{fingerprint}"
    earlier = await one(db, select(m.events).where(
        m.events.c.organization_id == ctx.org_id, m.events.c.call_id == call["id"],
        m.events.c.tool == tool_name, m.events.c.request_key == key,
    ))
    passed = call["identity_verified"] or tool_name in ("verify_guardian_identity", "record_disposition")
    checks = [routing.check("identity", passed, "Call identity requirement")]
    store_key = key
    changes = []
    collection_blocked = False
    if passed and call["ended_at"] is None and tool_name in ("create_payment_link", "record_promise_to_pay", "accept_policy_option"):
        guardian = await get(db, m.guardians, ctx.org_id, due["guardian_id"])
        policy = await ctx.policy()
        paused, _ = await routing.hold(ctx, due)
        complaint = policy["hold_on_open_high_priority_complaint"] and routing.complaint(await routing.learner_records(ctx, due))
        collection_blocked = bool(guardian["opted_out"] or paused or complaint)
        checks.append(routing.check("collection_allowed", not collection_blocked, "Opt-out and collection holds"))
    if call["ended_at"] is not None:
        result = failure("BLOCKED_BY_COMPLIANCE", "CALL_ENDED", "The call has ended")
        store_key = None
    elif collection_blocked:
        result = failure("BLOCKED_BY_COMPLIANCE", "COLLECTION_BLOCKED", "Collection is paused")
        store_key = None
    elif earlier:
        if earlier["fingerprint"] != fingerprint:
            raise ApiError(409, "IDEMPOTENCY_CONFLICT", "Idempotency key already used with other arguments")
        result = earlier["result_json"]
        store_key = None
    elif not passed:
        result = failure("IDENTITY_FAILED", "IDENTITY_REQUIRED", "Guardian identity must be verified")
        store_key = None
    else:
        try:
            async with db.begin_nested():
                result = await execute(tool_name, ctx, due, call, args)
        except ApiError as exc:
            category = "PTP_INVALID" if tool_name in ("accept_policy_option", "record_promise_to_pay") else "BLOCKED_BY_COMPLIANCE"
            result = failure(category, exc.code, exc.message)
        ids = {"claim_id": "payment_claim", "escalation_id": "escalation", "ptp_id": "promise_to_pay", "payment_id": "payment_record"}
        changes = [{"entity_type": entity, "entity_id": str(result["result"][field]), "change": "recorded"}
                   for field, entity in ids.items() if field in result["result"]]
        if tool_name == "verify_guardian_identity" and call["identity_attempts"] < 2 and not call["identity_verified"]:
            changes.append({"entity_type": "call_record", "entity_id": str(call["id"]), "change": "identity attempt recorded"})
        changes.extend({"entity_type": "promise_to_pay", "entity_id": str(item["ptp_id"]), "change": "created"}
                       for item in result["result"].get("promises", []))
    seq = await db.scalar(select(func.coalesce(func.max(m.events.c.seq), 0)).where(
        m.events.c.organization_id == ctx.org_id, m.events.c.call_id == call["id"],
    ))
    for field in {"dob_or_phone_last4", "learner_name", "reference_hint", "summary", "note"} & normalized.keys():
        normalized[field] = "[redacted]"
    await add(db, m.events, organization_id=ctx.org_id, call_id=call["id"], seq=seq + 1, tool=tool_name,
              args_json=normalized, result_json=jsonable_encoder(result), say_category=result["say_category"],
              compliance_json=checks, db_changes_json=changes, request_key=store_key, fingerprint=fingerprint)
    return result


@router.get("/calls/{call_id}/events")
async def call_events(call_id: UUID, ctx: Context = Depends(dashboard_context)):
    await get(ctx.db, m.calls, ctx.org_id, call_id)
    items = await rows(ctx.db, select(m.events).where(
        m.events.c.organization_id == ctx.org_id, m.events.c.call_id == call_id,
    ).order_by(m.events.c.seq))
    return {"items": [{"seq": item["seq"], "tool": item["tool"], "args": item["args_json"], "result": item["result_json"],
                       "say_category": item["say_category"], "compliance": item["compliance_json"],
                       "db_changes": item["db_changes_json"], "created_at": item["created_at"]} for item in items]}
