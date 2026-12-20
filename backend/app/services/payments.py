import hmac
import json
from datetime import timedelta
from uuid import UUID, uuid4

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert

from app import models as m
from app.core import ApiError, Context, add, get, local_now, now, one, organization
from app.db import settings
from app.providers.payments import ExistingLinkProvider, MockPaymentProvider, PaymentProvider, RazorpayTestProvider
from app.services.claims import apply_payment


def require_open_amount(due, amount):
    if due["status"] not in ("open", "partially_paid") or not 0 < amount <= due["amount_paise"] - due["paid_paise"]:
        raise ApiError(409, "AMOUNT_CONFLICT", "Link amount must fit the outstanding balance")


def response(payment):
    return {"payment_id": payment["id"], "provider": payment["provider"],
            "url": payment["url"], "is_simulated": payment["is_simulated"]}


def test_link_query(ctx, due, amount):
    return select(m.payments).where(
        m.payments.c.organization_id == ctx.org_id, m.payments.c.due_id == due["id"],
        m.payments.c.provider == RazorpayTestProvider.name, m.payments.c.amount_paise == amount,
    ).order_by(m.payments.c.created_at.desc()).limit(1)


async def create_link(ctx, due, amount):
    """Use a prepared test link or a provider that performs no network I/O."""
    require_open_amount(due, amount)
    provider: PaymentProvider = MockPaymentProvider()
    if ExistingLinkProvider.supports(due, ctx.org["is_seeded"]):
        provider = ExistingLinkProvider()
    elif not ctx.org["is_seeded"]:
        raise ApiError(409, "PAYMENT_PROVIDER_UNAVAILABLE", "An existing provider link is required for this organisation")
    elif RazorpayTestProvider.configured():
        available = await one(ctx.db, test_link_query(ctx, due, amount).where(
            m.payments.c.status == "pending", m.payments.c.url.is_not(None),
        ))
        if available:
            return response(available)
    payment_id = uuid4()
    link = await provider.create(payment_id, due, amount)
    payment = await add(ctx.db, m.payments, organization_id=ctx.org_id, id=payment_id, due_id=due["id"],
                        amount_paise=amount, provider=provider.name, url=link.url,
                        is_simulated=provider.is_simulated, status="pending")
    await ctx.log("payment_link_created", "due", due["id"], payment_id=str(payment_id))
    return response(payment)


async def create_dashboard_link(ctx, due, amount):
    require_open_amount(due, amount)
    if not ctx.org["is_seeded"] or not RazorpayTestProvider.configured():
        return await create_link(ctx, due, amount)
    available = await one(ctx.db, test_link_query(ctx, due, amount).where(
        m.payments.c.status == "pending", m.payments.c.url.is_not(None),
    ))
    if available:
        return response(available)
    creating = await one(ctx.db, test_link_query(ctx, due, amount).where(
        m.payments.c.status == "creating", m.payments.c.created_at > now() - timedelta(seconds=30),
    ))
    if creating:
        raise ApiError(409, "PAYMENT_LINK_IN_PROGRESS", "Link creation is in progress. Try again shortly.")
    provider = RazorpayTestProvider()
    payment = await add(ctx.db, m.payments, organization_id=ctx.org_id, due_id=due["id"],
                        amount_paise=amount, provider=provider.name, is_simulated=True, status="creating")
    # The reservation commits before the gateway call, which can outlive this process.
    await ctx.db.commit()
    try:
        link = await provider.create(payment["id"], due, amount)
    except ApiError:
        due = await get(ctx.db, m.dues, ctx.org_id, due["id"], lock=True)
        observed = await get(ctx.db, m.payments, ctx.org_id, payment["id"], lock=True)
        if observed["status"] == "verified":
            raise ApiError(409, "PAYMENT_ALREADY_VERIFIED", "The gateway payment was already applied")
        await ctx.db.execute(update(m.payments).where(
            m.payments.c.organization_id == ctx.org_id, m.payments.c.id == payment["id"],
        ).values(status="creation_failed"))
        return await create_link(ctx, due, amount)
    locked_due = await get(ctx.db, m.dues, ctx.org_id, due["id"], lock=True)
    current = await get(ctx.db, m.payments, ctx.org_id, payment["id"], lock=True)
    if current["status"] != "verified":
        require_open_amount(locked_due, amount)
    await ctx.db.execute(update(m.payments).where(m.payments.c.organization_id == ctx.org_id,
                                                 m.payments.c.id == payment["id"]).values(
        url=link.url, external_link_id=link.external_id, status="verified" if current["status"] == "verified" else "pending",
    ))
    await ctx.log("payment_link_created", "due", due["id"], payment_id=str(payment["id"]))
    return response(payment | {"url": link.url})


async def simulate(ctx, payment_id):
    if not ctx.org["is_seeded"]:
        raise ApiError(403, "DEMO_ONLY", "Simulated payments are limited to synthetic demo data")
    payment = await get(ctx.db, m.payments, ctx.org_id, payment_id)
    due = await get(ctx.db, m.dues, ctx.org_id, payment["due_id"], lock=True)
    payment = await get(ctx.db, m.payments, ctx.org_id, payment_id, lock=True)
    if payment["provider"] != "mock":
        raise ApiError(404, "NOT_FOUND", "Mock payment not found")
    if payment["status"] != "verified":
        txn = await add(ctx.db, m.transactions, organization_id=ctx.org_id, source="mock_gateway",
                        reference_id=str(payment_id), txn_date=local_now(ctx.org).date(),
                        amount_paise=payment["amount_paise"])
        await apply_payment(ctx, due, txn, payment)
    return due


async def razorpay_webhook(db, body, signature, event_id):
    if not RazorpayTestProvider.configured():
        raise ApiError(404, "NOT_FOUND", "Razorpay Test Mode is unavailable")
    expected = hmac.digest(settings().razorpay_test_webhook_secret.encode(), body, "sha256").hex()
    if not event_id or not hmac.compare_digest(expected.encode(), signature.encode()):
        raise ApiError(401, "INVALID_SIGNATURE", "Invalid payment webhook signature")
    try:
        event = json.loads(body)
        if event["event"] != "payment_link.paid":
            return {"ok": True}
        link = event["payload"]["payment_link"]["entity"]
        captured = event["payload"]["payment"]["entity"]
        payment_id = UUID(link["reference_id"])
        link_id, capture_id = link["id"], captured["id"]
        captured_amount, link_amount = captured["amount"], link["amount_paid"]
        if (not link_id.startswith("plink_") or not capture_id.startswith("pay_") or captured["status"] != "captured"
            or link["status"] != "paid" or captured["currency"] != "INR" or link["currency"] != "INR"
            or not link["order_id"] or link["order_id"] != captured["order_id"]
            or event["payload"].get("order", {}).get("entity", {}).get("public_key", "").startswith("rzp_live_")):
            raise ValueError("Unexpected payment fields")
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        raise ApiError(422, "INVALID_WEBHOOK", "Invalid payment webhook details") from exc
    # Resolve the tenant only through the server-issued payment reference in the signed event.
    existing = await one(db, select(m.payments).where(m.payments.c.id == payment_id,
                                                       m.payments.c.provider == RazorpayTestProvider.name))
    if existing is None:
        raise ApiError(404, "NOT_FOUND", "Test payment reference not found")
    org_id = existing["organization_id"]
    ctx = Context(db, await organization(db, org_id), actor="webhook")
    if not ctx.org["is_seeded"]:
        raise ApiError(403, "DEMO_ONLY", "Test payments are limited to synthetic demo data")
    due = await get(db, m.dues, org_id, existing["due_id"], lock=True)
    payment = await get(db, m.payments, org_id, payment_id, lock=True)
    if (type(captured_amount) is not int or type(link_amount) is not int
        or captured_amount != payment["amount_paise"] or link_amount != payment["amount_paise"]
        or (payment["external_link_id"] is not None and payment["external_link_id"] != link_id)):
        raise ApiError(409, "AMOUNT_CONFLICT", "Webhook does not match the test payment")
    receipt = await db.scalar(insert(m.webhooks).values(
        organization_id=org_id, external_event_id=event_id,
        payload={"type": "payment_link.paid", "payment_link_id": link_id, "payment_id": capture_id},
    ).on_conflict_do_nothing(index_elements=[m.webhooks.c.external_event_id]).returning(m.webhooks.c.id))
    if receipt is None or payment["status"] == "verified":
        return {"ok": True}
    await db.execute(update(m.payments).where(m.payments.c.organization_id == org_id, m.payments.c.id == payment_id)
                     .values(external_link_id=link_id))
    txn = await add(db, m.transactions, organization_id=org_id, source="razorpay_test", reference_id=capture_id,
                    amount_paise=payment["amount_paise"], txn_date=local_now(ctx.org).date())
    await apply_payment(ctx, due, txn, payment)
    return {"ok": True}
