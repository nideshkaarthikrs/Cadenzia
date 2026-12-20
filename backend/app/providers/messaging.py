from app import models as m
from app.core import add, now
from app.services.claims import update_due


class SimulatedMessagingAdapter:
    async def send_reminder(self, ctx, due, payment_url=None):
        message = "Please check your fee account with the institute."
        if payment_url:
            message = f"{message} {payment_url}"
        await add(ctx.db, m.communications, organization_id=ctx.org_id, due_id=due["id"],
                  guardian_id=due["guardian_id"], channel="reminder", message=message, is_simulated=True)
        await update_due(ctx, due["id"], reminder_count=due["reminder_count"] + 1, last_contacted_at=now())
        await ctx.log("reminder_simulated", "due", due["id"])
