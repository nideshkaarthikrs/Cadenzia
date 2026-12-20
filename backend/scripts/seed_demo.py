import argparse
import asyncio
import re
import json
import sys
from collections import defaultdict
from datetime import date, timedelta, time
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert

from app import models as m
from app.core import DEFAULT_POLICY, local_now, now
from app.db import ROOT, sessions

FIXTURES = (
    ("DEMO_VERIFIED", "Ramesh Kumar", "Arjun Kumar", "2009-04-12", "4821", "en", 8000),
    ("DEMO_NOT_FOUND", "Priya Sharma", "Ananya Sharma", "2010-08-03", "7712", "hi", 12000),
    ("DEMO_INSTALMENT", "Lakshmi Narayanan", "Karthik N", "2008-11-21", "3390", "ta", 24000),
    ("DEMO_DISCOUNT_REFUND", "Suresh Iyer", "Meera Iyer", "2009-01-30", "5504", "ta", 18000),
    ("DEMO_COMPLAINT", "Fatima Begum", "Ayaan Khan", "2010-06-15", "6617", "hi", 15000),
    ("DEMO_PROBABLE", "Kavita Rao", "Neel Rao", "2010-07-01", "8001", "en", 9000),
)


def ident(label, run=None):
    path = f"cadenzia/demo/runs/{run}/{label}" if run else f"cadenzia/demo/{label}"
    return uuid5(NAMESPACE_URL, path)


async def seed(write_output=True, run=None):
    if run is not None and not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,39}", run):
        raise ValueError("Run name must use 1 to 40 lowercase letters, digits or hyphens")

    def key_id(label):
        return ident(label, run)

    org = {
        "id": key_id("org"), "name": "Apex Learning Academy, Chennai", "org_type": "coaching",
        "timezone": "Asia/Kolkata", "window_start": time(8), "window_end": time(19),
        "grievance_contact": "accounts@example.invalid", "is_seeded": True,
        "frequency_caps": DEFAULT_POLICY["frequency_caps"],
    }
    today = local_now(org).date()
    yesterday = today - timedelta(days=1)
    output = {"organization_id": str(org["id"]), "user_id": str(key_id("user")), "fixtures": {},
              "payment_date": yesterday.isoformat()}
    staged = defaultdict(list)

    def save(table, key, **data):
        values = {"id": key_id(key), **data}
        if table is not m.orgs:
            values["organization_id"] = org["id"]
        staged[table].append(values)
        return values["id"]

    save(m.orgs, "org", **{key: val for key, val in org.items() if key != "id"})
    save(m.users, "user", name="Demo Operator")
    save(m.policies, "policy", settings=DEFAULT_POLICY)
    program = save(m.programs, "program", name="Foundation Programme", exam_date=today + timedelta(days=21),
                         term_start=today - timedelta(days=45), term_end=today + timedelta(days=45))
    extras = [
        (f"SEED_{i}", f"Synthetic Guardian {i:03}", f"Synthetic Learner {i:03}", "2010-02-01",
         f"{9000 + i:04}", ("en", "ta", "hi")[i % 3], 7000 + 500 * (i % 8))
        for i in range(114)
    ]
    for index, (key, guardian, learner, dob, suffix, language, amount) in enumerate((*FIXTURES, *extras)):
        phone = f"980000{suffix}"
        guardian_id = save(m.guardians, f"{key}/guardian", name=guardian, phone=phone,
                                 preferred_language=language, voice_consent_at=now(), message_consent_at=now())
        learner_id = save(m.learners, f"{key}/learner", guardian_id=guardian_id, program_id=program,
                                name=learner, dob=date.fromisoformat(dob))
        paid = index >= len(FIXTURES) and index % 6 == 0
        due_id = save(m.dues, key, learner_id=learner_id, guardian_id=guardian_id, instalment_label="Term Fee",
                            amount_paise=amount * 100, paid_paise=amount * 100 if paid else 0,
                            due_date=today - timedelta(days=3 + index % 12), status="paid" if paid else "open")
        if key.startswith("DEMO"):
            output["fixtures"][key] = str(due_id)
        if key == "DEMO_VERIFIED":
            save(m.transactions, "upi", reference_id="UPI412345678901", source="bank",
                       amount_paise=800_000, txn_date=yesterday, payer_name=guardian, payer_phone=phone)
        elif key == "DEMO_PROBABLE":
            save(m.transactions, "near", reference_id="UPI9000NEAR", source="bank",
                       amount_paise=900_050, txn_date=yesterday, payer_name=guardian, payer_phone=phone)
        elif key == "DEMO_COMPLAINT":
            save(m.records, "complaint", learner_id=learner_id, record_type="complaint",
                       status="open", priority="high", summary="batch cancelled")

    async with sessions()() as db, db.begin():
        for table in (m.orgs, m.users, m.policies, m.programs, m.guardians, m.learners,
                      m.dues, m.transactions, m.records):
            if staged[table]:
                await db.execute(insert(table).on_conflict_do_nothing(), staged[table])
        await db.execute(update(m.transactions).where(
            m.transactions.c.organization_id == org["id"],
            m.transactions.c.id.in_((key_id("upi"), key_id("near"))),
            m.transactions.c.matched_due_id.is_(None),
        ).values(txn_date=yesterday))
        transaction_date = await db.scalar(select(m.transactions.c.txn_date).where(
            m.transactions.c.organization_id == org["id"], m.transactions.c.id == key_id("upi"),
        ))
        output["payment_date"] = transaction_date.isoformat()
    if not write_output:
        return output
    filename = f"seed_output.{run}.json" if run else "seed_output.json"
    (ROOT / "backend" / filename).write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(output, indent=2))
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--run", help="Create a separate demo organisation with fresh fixtures")
    args = parser.parse_args()
    try:
        asyncio.run(seed(run=args.run))
    except ValueError as exc:
        parser.error(str(exc))
