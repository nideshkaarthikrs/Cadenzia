from datetime import timedelta

from rapidfuzz.fuzz import token_ratio
from sqlalchemy import select, update

from app import models as m
from app.core import ApiError, add, get, local_now, now, rows

PENDING = ("probable", "not_found")


def reference(value):
    return "".join((value or "").split()).casefold()


def score(tx, args, names, phone, tolerance):
    distance = abs((tx["txn_date"] - args.payment_date).days)
    amount_gap = abs(tx["amount_paise"] - args.claimed_amount_paise)
    return {
        "reference": 60 if reference(args.reference_hint) and reference(tx["reference_id"]) == reference(args.reference_hint) else 0,
        "amount": 25 if amount_gap == 0 else 15 if amount_gap <= tolerance else 0,
        "date": 10 if distance <= 1 else 5,
        "phone": 10 if tx["payer_phone"] and tx["payer_phone"] == phone else 0,
        "name": 5 if tx["payer_name"] and any(token_ratio(tx["payer_name"].casefold(), name.casefold()) >= 85 for name in names) else 0,
    }


def classify(scored, amount, outstanding, auto):
    if not scored or scored[0][1] < 50:
        return "not_found"
    best, points, _ = scored[0]
    unique = len(scored) == 1 or scored[1][1] < 85
    if auto and unique and points >= 85 and best["amount_paise"] == amount <= outstanding:
        return "verified"
    return "probable"


async def apply_payment(ctx, due, transaction, payment=None):
    if transaction["matched_due_id"] is not None:
        raise ApiError(409, "TRANSACTION_USED", "Transaction is already applied")
    amount = transaction["amount_paise"]
    total = due["paid_paise"] + amount
    if amount <= 0 or total > due["amount_paise"] or due["status"] not in ("open", "partially_paid", "disputed"):
        raise ApiError(409, "AMOUNT_CONFLICT", "Transaction exceeds the collectible balance")
    paid = total == due["amount_paise"]
    await ctx.db.execute(update(m.transactions).where(
        m.transactions.c.organization_id == ctx.org_id, m.transactions.c.id == transaction["id"],
    ).values(matched_due_id=due["id"]))
    changes = {"paid_paise": total, "status": "paid" if paid else "partially_paid"}
    await update_due(ctx, due["id"], **changes)
    due.update(changes)
    if payment is None:
        await add(ctx.db, m.payments, organization_id=ctx.org_id, due_id=due["id"], amount_paise=amount,
                  transaction_id=transaction["id"], provider=transaction["source"], status="verified",
                  is_simulated=ctx.org["is_seeded"])
    else:
        await ctx.db.execute(update(m.payments).where(
            m.payments.c.organization_id == ctx.org_id, m.payments.c.id == payment["id"],
        ).values(transaction_id=transaction["id"], status="verified"))
    await apply_to_promises(ctx, due)
    cancelled = await ctx.db.execute(update(m.jobs).where(
        m.jobs.c.organization_id == ctx.org_id, m.jobs.c.due_id == due["id"], m.jobs.c.status == "pending",
    ).values(status="cancelled").returning(m.jobs.c.kind))
    if paid and any(kind == "reminder" for kind in cancelled.scalars()):
        await ctx.log("reminder_prevented", "due", due["id"], reason="verified")
    await ctx.log("payment_verified", "due", due["id"], amount_paise=amount, transaction_id=str(transaction["id"]))


async def apply_to_promises(ctx, due):
    scheduled = await rows(ctx.db, select(m.promises).where(
        m.promises.c.organization_id == ctx.org_id, m.promises.c.due_id == due["id"],
        m.promises.c.status.in_(("active", "broken", "kept")),
    ).order_by(m.promises.c.promised_date, m.promises.c.created_at))
    if not scheduled:
        return
    # Verified payments since the first promise cover its schedule in due-date order.
    first_created = min(item["created_at"] for item in scheduled)
    evidence = await rows(ctx.db, select(m.transactions.c.amount_paise, m.transactions.c.txn_date).join(
        m.payments, m.payments.c.transaction_id == m.transactions.c.id,
    ).where(m.payments.c.organization_id == ctx.org_id, m.transactions.c.organization_id == ctx.org_id,
            m.payments.c.due_id == due["id"], m.payments.c.status == "verified", m.payments.c.created_at >= first_created))
    cumulative = 0
    today = local_now(ctx.org).date()
    for promise in scheduled:
        cumulative += promise["amount_paise"]
        timely = sum(item["amount_paise"] for item in evidence if item["txn_date"] <= promise["promised_date"])
        status = "kept" if timely >= cumulative else "broken" if today > promise["promised_date"] else "active"
        if status != promise["status"]:
            await ctx.db.execute(update(m.promises).where(
                m.promises.c.organization_id == ctx.org_id, m.promises.c.id == promise["id"],
            ).values(status=status))


async def update_due(ctx, due_id, **changes):
    await ctx.db.execute(update(m.dues).where(
        m.dues.c.organization_id == ctx.org_id, m.dues.c.id == due_id,
    ).values(**changes))


async def pending_claims(ctx, due_id):
    return await rows(ctx.db, select(m.claims).where(
        m.claims.c.organization_id == ctx.org_id, m.claims.c.due_id == due_id, m.claims.c.status.in_(PENDING),
    ))


async def verify(ctx, due, args):
    policy = await ctx.policy()
    guardian = await get(ctx.db, m.guardians, ctx.org_id, due["guardian_id"])
    learner = await get(ctx.db, m.learners, ctx.org_id, due["learner_id"])
    available = await rows(ctx.db, select(m.transactions).where(
        m.transactions.c.organization_id == ctx.org_id,
        m.transactions.c.txn_date.between(args.payment_date - timedelta(days=5), args.payment_date + timedelta(days=5)),
        m.transactions.c.matched_due_id.is_(None),
    ).order_by(m.transactions.c.id).with_for_update())
    scored = []
    for tx in available:
        parts = score(tx, args, (guardian["name"], learner["name"]), guardian["phone"], policy["auto_match_tolerance_paise"])
        scored.append((tx, sum(parts.values()), parts))
    scored.sort(key=lambda item: -item[1])
    status = classify(scored, args.claimed_amount_paise, due["amount_paise"] - due["paid_paise"],
                      policy["auto_reconcile_exact_match"] and due["status"] in ("open", "partially_paid"))
    pause_until = now() + timedelta(hours=48) if status == "not_found" else None
    claim = await add(
        ctx.db, m.claims, organization_id=ctx.org_id, due_id=due["id"], status=status,
        claimed_amount_paise=args.claimed_amount_paise, claimed_date=args.payment_date,
        claimed_reference=args.reference_hint, claimed_method=args.method,
        confidence_score=scored[0][1] if scored else 0, auto_verified=status == "verified", pause_until=pause_until,
    )
    if scored:
        await ctx.db.execute(m.candidates.insert(), [
            dict(organization_id=ctx.org_id, claim_id=claim["id"], transaction_id=tx["id"], score=points, breakdown=parts)
            for tx, points, parts in scored
        ])
    if status == "verified":
        await apply_payment(ctx, due, scored[0][0])
    action = "claim_verified" if status == "verified" else "claim_paused"
    if pause_until is not None:
        await add(ctx.db, m.jobs, organization_id=ctx.org_id, due_id=due["id"], kind="pause_expiry",
                  status="pending", subject_id=claim["id"], run_at=pause_until)
    await ctx.log(action, "due", due["id"], claim_id=str(claim["id"]), status=status)
    return claim


async def review(ctx, claim_id, transaction_id, notes):
    claim = await get(ctx.db, m.claims, ctx.org_id, claim_id)
    due = await get(ctx.db, m.dues, ctx.org_id, claim["due_id"], lock=True)
    claim = await get(ctx.db, m.claims, ctx.org_id, claim_id, lock=True)
    if claim["status"] not in PENDING:
        raise ApiError(409, "CLAIM_REVIEWED", "Claim has already been reviewed")
    status = "rejected"
    if transaction_id is not None:
        txn = await get(ctx.db, m.transactions, ctx.org_id, transaction_id, lock=True)
        await apply_payment(ctx, due, txn)
        status = "verified"
    item = await get_updated_claim(ctx, claim_id, status, notes)
    await ctx.log("claim_" + status, "due", due["id"], claim_id=str(claim_id))
    return item, due


async def get_updated_claim(ctx, claim_id, status, notes):
    result = await ctx.db.execute(update(m.claims).where(
        m.claims.c.organization_id == ctx.org_id, m.claims.c.id == claim_id,
    ).values(status=status, notes=notes, pause_until=None).returning(m.claims))
    return dict(result.mappings().one())
