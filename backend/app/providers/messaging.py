from sqlalchemy import insert, update

from app import models as m
from app.core import add, now
from app.services.claims import update_due

REMINDER_TEXT = "Please check your fee account with the institute."

class SimulatedMessagingAdapter:
    async def send_reminder(self, ctx, due, payment_url=None):
        message = REMINDER_TEXT
        if payment_url:
            message = f"{message} {payment_url}"
        await add(ctx.db, m.communications, organization_id=ctx.org_id, due_id=due["id"],
                  guardian_id=due["guardian_id"], channel="reminder", message=message, is_simulated=True)
        await update_due(ctx, due["id"], reminder_count=due["reminder_count"] + 1, last_contacted_at=now())
        await ctx.log("reminder_simulated", "due", due["id"])

    async def send_reminders(self, ctx, dues):
        await ctx.db.execute(insert(m.communications), [{
            "organization_id": ctx.org_id, "due_id": due["id"], "guardian_id": due["guardian_id"],
            "channel": "reminder", "message": REMINDER_TEXT, "is_simulated": True,
        } for due in dues])
        await ctx.db.execute(update(m.dues).where(
            m.dues.c.organization_id == ctx.org_id, m.dues.c.id.in_([due["id"] for due in dues]),
        ).values(reminder_count=m.dues.c.reminder_count + 1, last_contacted_at=now()))
        await ctx.db.execute(insert(m.audit), [{
            "organization_id": ctx.org_id, "actor_type": ctx.actor, "actor_id": ctx.user_id,
            "action": "reminder_simulated", "entity_type": "due", "entity_id": due["id"], "details": {},
        } for due in dues])
