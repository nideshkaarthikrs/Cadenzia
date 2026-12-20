from datetime import datetime, time, timedelta

from sqlalchemy import func, select, update

from app import models as m
from app.core import add, get, local_now, now, one, rows
from app.providers.messaging import SimulatedMessagingAdapter
from app.services.claims import pending_claims, update_due

ACTIONS = ("SUPPRESS_VERIFIED", "LOW_COST_REMINDER", "AI_VOICE_CALL",
           "SCHEDULED_CALLBACK", "HUMAN_ESCALATION", "WAIT")


async def related(ctx, table, due_id):
    return await rows(ctx.db, select(table).where(
        table.c.organization_id == ctx.org_id, table.c.due_id == due_id,
    ).order_by(table.c.created_at.desc(), table.c.id))


async def learner_records(ctx, due):
    return await rows(ctx.db, select(m.records).where(
        m.records.c.organization_id == ctx.org_id, m.records.c.learner_id == due["learner_id"],
    ))


def complaint(records):
    return any(record["record_type"] == "complaint" and record["status"] == "open"
               and record["priority"] == "high" for record in records)


async def hold(ctx, due):
    pending = await pending_claims(ctx, due["id"])
    escalations = await related(ctx, m.escalations, due["id"])
    if any(item["status"] in ("open", "in_review") and item["reason_code"] == "complaint_hold" for item in escalations):
        return "complaint_hold", None
    if due["pause_reason"] and (due["pause_until"] is None or due["pause_until"] > now()):
        return due["pause_reason"], due["pause_until"]
    if any(item["status"] == "probable" for item in pending):
        return "claim_pending", None
    active = [item["pause_until"] for item in pending if item["pause_until"] and item["pause_until"] > now()]
    return ("claim_pending", max(active)) if active else (None, None)


def check(name, passed, detail):
    return {"check": name, "passed": bool(passed), "detail": detail}


async def compliance(ctx, due, guardian, channel, *, allow_demo_complaint=False):
    org = ctx.org
    local = local_now(org)
    window = org["window_start"] <= local.time() < org["window_end"]
    day = datetime.combine(local.date(), time.min, local.tzinfo)
    week = day - timedelta(days=local.weekday())
    pending, _ = await hold(ctx, due)
    policy = await ctx.policy()
    complaint_hold = policy["hold_on_open_high_priority_complaint"] and complaint(await learner_records(ctx, due))
    if channel == "voice":
        table, daily, weekly = m.calls, "calls_per_day", "calls_per_week"
        consent = guardian["voice_consent_at"]
    else:
        table, daily, weekly = m.communications, "messages_per_day", None
        consent = guardian["message_consent_at"]
    query = select(func.count()).select_from(table).where(
        table.c.organization_id == ctx.org_id, table.c.guardian_id == guardian["id"],
    )
    if channel != "voice":
        query = query.where(table.c.channel == "reminder")
    caps = policy["frequency_caps"]
    daily_ok = await ctx.db.scalar(query.where(table.c.created_at >= day)) < caps[daily]
    weekly_ok = weekly is None or await ctx.db.scalar(query.where(table.c.created_at >= week)) < caps[weekly]
    return [
        check("calling_window", window or org["demo_override_active"], "Demo override" if not window and org["demo_override_active"] else "Organisation calling window"),
        check("frequency_caps", daily_ok and weekly_ok, "Guardian contact frequency"),
        check("opted_out", not guardian["opted_out"], "Guardian contact preference"),
        check("active_pause", not pending and (not complaint_hold or allow_demo_complaint), "Collection holds"),
        check("consent", consent is not None, "Consent for this channel"),
    ]


def choose(*, status, opted_out, pause, escalated, active_promise, broken, missed, reminders, replied, allowed, today):
    if status == "paid":
        return "SUPPRESS_VERIFIED", "verified_paid", "Payment is verified"
    if opted_out:
        return "SUPPRESS_VERIFIED", "opted_out", "Guardian opted out"
    if status in ("written_off", "disputed"):
        return "WAIT", "closed_or_disputed", "Due requires no automated collection"
    if escalated:
        return "HUMAN_ESCALATION", "open_escalation", "Accounts team needs to review"
    if pause:
        return "WAIT", "paused", "Collection is paused"
    if active_promise and active_promise > today:
        return "WAIT", "promise_pending", "Promise is not yet due"
    if missed >= 3:
        return "HUMAN_ESCALATION", "no_contact", "Three unanswered calls"
    if not allowed:
        return "SCHEDULED_CALLBACK", "outreach_limit", "Wait for the next permitted contact slot"
    if active_promise == today:
        return "LOW_COST_REMINDER", "promise_due", "Promise is due today"
    if broken or reminders >= 2 or replied:
        return "AI_VOICE_CALL", "voice_follow_up", "A conversation is needed"
    return "LOW_COST_REMINDER", "reminder_first", "Start with a low-cost reminder"


async def recommend(ctx, due, guardian, program):
    today = local_now(ctx.org).date()
    policy = await ctx.policy()
    pause, _ = await hold(ctx, due)
    promises = await related(ctx, m.promises, due["id"])
    active = min((p["promised_date"] for p in promises if p["status"] == "active" and p["promised_date"] >= today), default=None)
    broken = any(p["status"] == "broken" or (p["status"] == "active" and p["promised_date"] < today) for p in promises)
    escalated = any(item["status"] in ("open", "in_review") for item in await related(ctx, m.escalations, due["id"]))
    escalated |= policy["hold_on_open_high_priority_complaint"] and complaint(await learner_records(ctx, due))
    call_history = await related(ctx, m.calls, due["id"])
    missed = 0
    for call in (call for call in call_history if call["ended_at"]):
        if call["outcome_code"] not in {"no_contact", "unanswered", "no_answer"}:
            break
        missed += 1
    args = dict(status=due["status"], opted_out=guardian["opted_out"], pause=pause, escalated=escalated,
                active_promise=active, broken=broken, missed=missed, reminders=due["reminder_count"],
                replied=due["guardian_replied"], today=today)
    provisional = choose(**args, allowed=True)[0]
    channel = "reminder" if provisional == "LOW_COST_REMINDER" else "voice"
    checks = await compliance(ctx, due, guardian, channel)
    action, rule, rationale = choose(**args, allowed=all(entry["passed"] for entry in checks))
    if action == "SCHEDULED_CALLBACK" and any(not entry["passed"] and entry["check"] in {"consent", "active_pause"} for entry in checks):
        action, rule, rationale = "WAIT", "outreach_blocked", "Consent or policy blocks contact"
    costs = policy["channel_costs_paise"]
    urgency = 2 if 0 <= (program["exam_date"] - today).days <= 14 else 1
    overdue = max(0, (today - due["due_date"]).days)
    return dict(recommended_action=action, rule_name=rule, rationale=rationale, compliance=checks,
                estimated_cost_paise=costs.get({"LOW_COST_REMINDER": "reminder", "AI_VOICE_CALL": "voice_call",
                                               "HUMAN_ESCALATION": "human_review"}.get(action), 0),
                fixed_voice_baseline_paise=costs["voice_call"] * (int(overdue >= 3) + int(overdue >= 7)),
                priority_score=(due["amount_paise"] - due["paid_paise"]) * overdue * urgency)


async def escalate(ctx, due, reason, summary, call_id=None):
    for item in await related(ctx, m.escalations, due["id"]):
        if item["reason_code"] == reason and item["status"] in ("open", "in_review"):
            return item
    item = await add(ctx.db, m.escalations, organization_id=ctx.org_id, due_id=due["id"], call_id=call_id,
                     reason_code=reason, summary=summary, priority="high" if reason in ("refund", "complaint_hold", "dispute") else "normal",
                     status="open")
    pause_reason = reason if reason in ("complaint_hold", "dispute", "hardship") else "escalation"
    await update_due(ctx, due["id"], pause_reason=pause_reason, pause_until=None)
    await ctx.log("escalated", "due", due["id"], escalation_id=str(item["id"]), reason=reason)
    return item


async def schedule_callback(ctx, due, run_at):
    if not any(job["kind"] == "callback" and job["status"] == "pending" for job in await related(ctx, m.jobs, due["id"])):
        await add(ctx.db, m.jobs, organization_id=ctx.org_id, due_id=due["id"],
                  kind="callback", status="pending", run_at=run_at)
        await ctx.log("callback_scheduled", "due", due["id"], run_at=run_at.isoformat())


async def run_router(ctx):
    actions = dict.fromkeys(ACTIONS, 0)
    count = messages = 0
    await ctx.db.execute(select(m.guardians.c.id).where(
        m.guardians.c.organization_id == ctx.org_id,
    ).order_by(m.guardians.c.id).with_for_update())
    today = local_now(ctx.org).date()
    await ctx.db.execute(update(m.promises).where(
        m.promises.c.organization_id == ctx.org_id, m.promises.c.status == "active",
        m.promises.c.promised_date < today,
    ).values(status="broken"))
    ids = await ctx.db.scalars(select(m.dues.c.id).where(m.dues.c.organization_id == ctx.org_id).order_by(m.dues.c.id))
    for due_id in ids:
        due = await get(ctx.db, m.dues, ctx.org_id, due_id, lock=True)
        if due["status"] == "written_off":
            continue
        guardian = await get(ctx.db, m.guardians, ctx.org_id, due["guardian_id"], lock=True)
        learner = await get(ctx.db, m.learners, ctx.org_id, due["learner_id"])
        program = await get(ctx.db, m.programs, ctx.org_id, learner["program_id"])
        item = await recommend(ctx, due, guardian, program)
        prior = await related(ctx, m.decisions, due_id)
        await add(ctx.db, m.decisions, organization_id=ctx.org_id, due_id=due_id, **item)
        action = item["recommended_action"]
        actions[action] += 1
        count += 1
        if action == "LOW_COST_REMINDER":
            await send_reminder(ctx, due, item["rule_name"])
            messages += 1
        elif action == "SCHEDULED_CALLBACK":
            local = local_now(ctx.org)
            window_start = datetime.combine(local.date(), ctx.org["window_start"], local.tzinfo)
            slot = window_start if local < window_start else window_start + timedelta(days=1)
            await schedule_callback(ctx, due, slot)
        elif action == "HUMAN_ESCALATION":
            if item["rule_name"] == "no_contact":
                await escalate(ctx, due, "human_requested", "Three unanswered calls")
            elif complaint(await learner_records(ctx, due)) and (await ctx.policy())["hold_on_open_high_priority_complaint"]:
                await escalate(ctx, due, "complaint_hold", "Open high-priority complaint")
        reason = item["rule_name"]
        if reason in {"verified_paid", "paused", "open_escalation"} and (not prior or prior[0]["rule_name"] != reason):
            await ctx.log("reminder_prevented", "due", due_id, reason=reason)
    return {"decisions": count, "by_action": actions, "messages_simulated": messages}


async def send_reminder(ctx, due, rule_name):
    from app.services.payments import create_link

    payment_url = None
    if rule_name == "promise_due":
        today = local_now(ctx.org).date()
        promised = sum(p["amount_paise"] for p in await related(ctx, m.promises, due["id"])
                       if p["status"] == "active" and p["promised_date"] == today)
        outstanding = due["amount_paise"] - due["paid_paise"]
        if promised and outstanding:
            link = await create_link(ctx, due, min(promised, outstanding))
            payment_url = link["url"]
    await SimulatedMessagingAdapter().send_reminder(ctx, due, payment_url)
