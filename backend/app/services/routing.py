from datetime import datetime, time, timedelta

from sqlalchemy import func, insert, select, update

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
    return effective_hold(due, pending, escalations, now())


def effective_hold(due, pending, escalations, current):
    if any(item["status"] in ("open", "in_review") and item["reason_code"] == "complaint_hold" for item in escalations):
        return "complaint_hold", None
    if due["pause_reason"] and (due["pause_until"] is None or due["pause_until"] > current):
        return due["pause_reason"], due["pause_until"]
    if any(item["status"] == "probable" for item in pending):
        return "claim_pending", None
    active = [item["pause_until"] for item in pending if item["pause_until"] and item["pause_until"] > current]
    return ("claim_pending", max(active)) if active else (None, None)


def check(name, passed, detail):
    return {"check": name, "passed": bool(passed), "detail": detail}


async def compliance(ctx, due, guardian, channel, *, allow_demo_complaint=False):
    org = ctx.org
    local = local_now(org)
    day = datetime.combine(local.date(), time.min, local.tzinfo)
    week = day - timedelta(days=local.weekday())
    pending, _ = await hold(ctx, due)
    policy = await ctx.policy()
    complaint_hold = policy["hold_on_open_high_priority_complaint"] and complaint(await learner_records(ctx, due))
    if channel == "voice":
        table, daily, weekly = m.calls, "calls_per_day", "calls_per_week"
    else:
        table, daily, weekly = m.communications, "messages_per_day", None
    query = select(func.count()).select_from(table).where(
        table.c.organization_id == ctx.org_id, table.c.guardian_id == guardian["id"],
    )
    if channel != "voice":
        query = query.where(table.c.channel == "reminder")
    caps = policy["frequency_caps"]
    daily_ok = await ctx.db.scalar(query.where(table.c.created_at >= day)) < caps[daily]
    weekly_ok = weekly is None or await ctx.db.scalar(query.where(table.c.created_at >= week)) < caps[weekly]
    return compliance_checks(org, guardian, channel, local, daily_ok and weekly_ok,
                             not pending and (not complaint_hold or allow_demo_complaint))


def compliance_checks(org, guardian, channel, local, under_cap, collection_allowed):
    window = org["window_start"] <= local.time() < org["window_end"]
    consent = guardian["voice_consent_at" if channel == "voice" else "message_consent_at"]
    return [
        check("calling_window", window or org["demo_override_active"], "Demo override" if not window and org["demo_override_active"] else "Organisation calling window"),
        check("frequency_caps", under_cap, "Guardian contact frequency"),
        check("opted_out", not guardian["opted_out"], "Guardian contact preference"),
        check("active_pause", collection_allowed, "Collection holds"),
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
    escalations = await related(ctx, m.escalations, due["id"])
    complaint_hold = policy["hold_on_open_high_priority_complaint"] and complaint(await learner_records(ctx, due))
    call_history = await related(ctx, m.calls, due["id"])
    args = decision_inputs(due, guardian, today, pause, promises, escalations, complaint_hold, call_history)
    channel = "reminder" if choose(**args, allowed=True)[0] == "LOW_COST_REMINDER" else "voice"
    checks = await compliance(ctx, due, guardian, channel)
    return decision_result(args, due, program, policy, checks)


def decision_inputs(due, guardian, today, pause, promises, escalations, complaint_hold, call_history):
    active = min((p["promised_date"] for p in promises if p["status"] == "active" and p["promised_date"] >= today), default=None)
    broken = any(p["status"] == "broken" or (p["status"] == "active" and p["promised_date"] < today) for p in promises)
    escalated = any(item["status"] in ("open", "in_review") for item in escalations)
    escalated |= complaint_hold
    missed = 0
    for call in (call for call in call_history if call["ended_at"]):
        if call["outcome_code"] not in {"no_contact", "unanswered", "no_answer"}:
            break
        missed += 1
    args = dict(status=due["status"], opted_out=guardian["opted_out"], pause=pause, escalated=escalated,
                active_promise=active, broken=broken, missed=missed, reminders=due["reminder_count"],
                replied=due["guardian_replied"], today=today)
    return args


def decision_result(args, due, program, policy, checks):
    today = args["today"]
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
    from app.services.routing_snapshot import load_snapshot

    actions = dict.fromkeys(ACTIONS, 0)
    await ctx.db.execute(select(m.guardians.c.id).where(
        m.guardians.c.organization_id == ctx.org_id,
    ).order_by(m.guardians.c.id).with_for_update())
    dues = await rows(ctx.db, select(m.dues).where(
        m.dues.c.organization_id == ctx.org_id, m.dues.c.status != "written_off",
    ).order_by(m.dues.c.id).with_for_update())
    if not dues:
        return {"decisions": 0, "by_action": actions, "messages_simulated": 0}
    local = local_now(ctx.org)
    today = local.date()
    await ctx.db.execute(update(m.promises).where(
        m.promises.c.organization_id == ctx.org_id, m.promises.c.status == "active",
        m.promises.c.promised_date < today,
    ).values(status="broken"))
    snapshot = await load_snapshot(ctx, dues)
    latest = {item["due_id"]: item["rule_name"] for item in await rows(
        ctx.db, select(m.decisions.c.due_id, m.decisions.c.rule_name).distinct(m.decisions.c.due_id).where(
            m.decisions.c.organization_id == ctx.org_id,
        ).order_by(m.decisions.c.due_id, m.decisions.c.created_at.desc(), m.decisions.c.id),
    )}
    scheduled = set(await ctx.db.scalars(select(m.jobs.c.due_id).where(
        m.jobs.c.organization_id == ctx.org_id, m.jobs.c.kind == "callback",
        m.jobs.c.status.in_(("pending", "running")),
    )))
    window_start = datetime.combine(today, ctx.org["window_start"], local.tzinfo)
    slot = window_start if local < window_start else window_start + timedelta(days=1)
    decisions, reminders, callbacks, audit = [], [], [], []
    messages = 0

    def log_entry(due_id, action, **details):
        audit.append({"organization_id": ctx.org_id, "actor_type": ctx.actor, "actor_id": ctx.user_id,
                      "action": action, "entity_type": "due", "entity_id": due_id, "details": details})

    for due in dues:
        item = snapshot.recommendation(due)
        due_id, guardian_id = due["id"], due["guardian_id"]
        decisions.append({"organization_id": ctx.org_id, "due_id": due_id, **item})
        action, reason = item["recommended_action"], item["rule_name"]
        actions[action] += 1
        if action == "LOW_COST_REMINDER":
            if reason == "promise_due":
                await send_reminder(ctx, due, reason)
            else:
                reminders.append(due)
            snapshot.reminders_today[guardian_id] = snapshot.reminders_today.get(guardian_id, 0) + 1
            messages += 1
        elif action == "SCHEDULED_CALLBACK" and due_id not in scheduled:
            callbacks.append({"organization_id": ctx.org_id, "due_id": due_id,
                              "kind": "callback", "status": "pending", "run_at": slot})
            log_entry(due_id, "callback_scheduled", run_at=slot.isoformat())
        elif action == "HUMAN_ESCALATION":
            if reason == "no_contact":
                await escalate(ctx, due, "human_requested", "Three unanswered calls")
            elif snapshot.policy["hold_on_open_high_priority_complaint"] and complaint(snapshot.related_records(due)):
                await escalate(ctx, due, "complaint_hold", "Open high-priority complaint")
        if reason in {"verified_paid", "paused", "open_escalation"} and latest.get(due_id) != reason:
            log_entry(due_id, "reminder_prevented", reason=reason)

    if reminders:
        await SimulatedMessagingAdapter().send_reminders(ctx, reminders)
    for table, records in ((m.decisions, decisions), (m.jobs, callbacks), (m.audit, audit)):
        if records:
            await ctx.db.execute(insert(table), records)
    return {"decisions": len(decisions), "by_action": actions, "messages_simulated": messages}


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
