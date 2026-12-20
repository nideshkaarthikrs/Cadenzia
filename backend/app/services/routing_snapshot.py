from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, time, timedelta

from sqlalchemy import func, select

from app import models as m
from app.core import local_now, rows
from app.services.claims import PENDING
from app.services.routing import (
    choose, complaint, compliance_checks, decision_inputs, decision_result, effective_hold,
)


@dataclass
class RoutingSnapshot:
    org: dict
    policy: dict
    local: datetime
    learners: dict
    programs: dict
    guardians: dict
    groups: dict
    calls_today: dict
    calls_this_week: dict
    reminders_today: dict

    def group(self, table, key):
        return self.groups[table].get(key, ())

    def related_records(self, due):
        return self.group(m.records, due["learner_id"])

    def hold(self, due):
        return effective_hold(due, self.group(m.claims, due["id"]),
                              self.group(m.escalations, due["id"]), self.local)

    def recommendation(self, due):
        due_id = due["id"]
        guardian_id = due["guardian_id"]
        guardian = self.guardians[guardian_id]
        learner = self.learners[due["learner_id"]]
        complaint_hold = self.policy["hold_on_open_high_priority_complaint"] and complaint(self.related_records(due))
        pause, _ = self.hold(due)
        args = decision_inputs(
            due, guardian, self.local.date(), pause, self.group(m.promises, due_id),
            self.group(m.escalations, due_id), complaint_hold, self.group(m.calls, due_id),
        )
        caps = self.policy["frequency_caps"]
        if choose(**args, allowed=True)[0] == "LOW_COST_REMINDER":
            channel = "reminder"
            under_cap = self.reminders_today.get(guardian_id, 0) < caps["messages_per_day"]
        else:
            channel = "voice"
            under_cap = (self.calls_today.get(guardian_id, 0) < caps["calls_per_day"]
                         and self.calls_this_week.get(guardian_id, 0) < caps["calls_per_week"])
        checks = compliance_checks(self.org, guardian, channel, self.local, under_cap,
                                   not pause and not complaint_hold)
        return decision_result(args, due, self.programs[learner["program_id"]], self.policy, checks)


async def load_snapshot(ctx, dues):
    if not dues:
        raise ValueError("Routing snapshot requires at least one due")
    due_ids = {item["id"] for item in dues}
    learner_ids = {item["learner_id"] for item in dues}
    guardian_ids = {item["guardian_id"] for item in dues}

    async def indexed(table, ids):
        records = await rows(ctx.db, select(table).where(table.c.organization_id == ctx.org_id, table.c.id.in_(ids)))
        return {item["id"]: item for item in records}

    learners = await indexed(m.learners, learner_ids)
    programs = await indexed(m.programs, {item["program_id"] for item in learners.values()})
    guardians = await indexed(m.guardians, guardian_ids)
    grouped = {}
    for table in (m.records, m.claims, m.escalations, m.promises, m.calls):
        key = "learner_id" if table is m.records else "due_id"
        query = select(table).where(table.c.organization_id == ctx.org_id,
                                    table.c[key].in_(learner_ids if table is m.records else due_ids))
        if table is m.claims:
            query = query.where(table.c.status.in_(PENDING))
        if table is m.calls:
            query = query.with_only_columns(table.c.due_id, table.c.ended_at, table.c.outcome_code)
            query = query.order_by(table.c.created_at.desc(), table.c.id)
        index = defaultdict(list)
        for item in await rows(ctx.db, query):
            index[item[key]].append(item)
        grouped[table] = index

    local = local_now(ctx.org)
    day = datetime.combine(local.date(), time.min, local.tzinfo)
    week = day - timedelta(days=local.weekday())
    calls = m.calls
    call_counts = await rows(ctx.db, select(
        calls.c.guardian_id, func.count().label("weekly"),
        func.count().filter(calls.c.created_at >= day).label("daily"),
    ).where(calls.c.organization_id == ctx.org_id, calls.c.guardian_id.in_(guardian_ids),
            calls.c.created_at >= week).group_by(calls.c.guardian_id))
    messages = m.communications
    reminder_counts = await rows(ctx.db, select(messages.c.guardian_id, func.count().label("daily")).where(
        messages.c.organization_id == ctx.org_id, messages.c.guardian_id.in_(guardian_ids),
        messages.c.created_at >= day, messages.c.channel == "reminder",
    ).group_by(messages.c.guardian_id))
    return RoutingSnapshot(
        ctx.org, await ctx.policy(), local, learners, programs, guardians, grouped,
        {item["guardian_id"]: item["daily"] for item in call_counts},
        {item["guardian_id"]: item["weekly"] for item in call_counts},
        {item["guardian_id"]: item["daily"] for item in reminder_counts},
    )
