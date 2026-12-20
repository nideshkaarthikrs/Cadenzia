import asyncio
import csv
import hmac
import io
import json
import os
from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import event as sqlalchemy_event
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app import models as m
from app.core import Context, now, organization
from app.db import db_session, settings
from app.main import app
from app.providers.payments import ProviderLink, RazorpayTestProvider
from app.services.calls import create_call
from app.workers import scheduler
from scripts import seed_demo

pytestmark = pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="requires a disposable PostgreSQL schema")


@pytest.mark.asyncio
async def test_demo_flows(monkeypatch):
    db_url = os.environ["TEST_DATABASE_URL"]
    schema = "demo_test_" + uuid4().hex
    admin = create_async_engine(db_url)
    db_engine = create_async_engine(db_url, connect_args={"server_settings": {"search_path": schema}})
    async with admin.begin() as connection:
        await connection.execute(text(f"CREATE SCHEMA {schema}"))
    session = async_sessionmaker(db_engine, expire_on_commit=False)

    async def provide():
        async with session() as db:
            yield db
            await db.commit()

    monkeypatch.setattr(seed_demo, "sessions", lambda: session)
    monkeypatch.setattr(scheduler, "sessions", lambda: session)
    monkeypatch.setattr(settings(), "demo_access_key", "demo-test")
    monkeypatch.setattr(settings(), "voice_tool_secret", "tool-test")
    app.dependency_overrides[db_session] = provide
    try:
        async with db_engine.begin() as conn:
            await conn.run_sync(m.metadata.create_all)
        output = await seed_demo.seed(write_output=False)
        await seed_demo.seed(write_output=False)
        org = UUID(output["organization_id"])
        user = UUID(output["user_id"])
        headers = {"X-Org-Id": str(org), "X-User-Id": str(user), "X-Demo-Key": "demo-test"}
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test", headers=headers) as client:
            query_count = 0

            def count_query(*args):
                nonlocal query_count
                query_count += 1

            sqlalchemy_event.listen(db_engine.sync_engine, "before_cursor_execute", count_query)
            try:
                first_page = await client.get("/api/v1/dues?page_size=1")
            finally:
                sqlalchemy_event.remove(db_engine.sync_engine, "before_cursor_execute", count_query)
            assert first_page.status_code == 200
            assert first_page.json()["total"] == 120 and len(first_page.json()["items"]) == 1
            assert query_count <= 16
            async def send(path, body, expected=200):
                reply = await client.post("/api/v1" + path, json=body)
                assert reply.status_code == expected, reply.text
                return reply.json()

            async def start(fixture, mode="mock"):
                async with session.begin() as db:
                    call = await create_call(Context(db, await organization(db, org), user), UUID(output["fixtures"][fixture]), mode)
                return {"call_id": str(call["id"]), "due_id": str(call["due_id"])}

            async def tool(name, base, **body):
                return await send("/voice/tools/" + name, base | body)

            await send("/orgs/current/demo-override", {"active": True})
            monkeypatch.setenv("GRIEVANCE_CONTACT", "+1 202 555 0142")
            session_data = await send("/voice/sessions", {"due_id": output["fixtures"]["DEMO_VERIFIED"], "mode": "mock"})
            assert session_data["dynamic_variables"]["grievance_contact"] == "+1 202 555 0142"
            verified = {"call_id": session_data["call_id"], "due_id": output["fixtures"]["DEMO_VERIFIED"]}
            assert (await tool("get_account_context", verified))["say_category"] == "IDENTITY_FAILED"
            wrong = await tool("verify_guardian_identity", verified, learner_name="Arjun Kumar", dob_or_phone_last4="1234")
            assert wrong["result"] == {"verified": False, "attempts_left": 1}
            assert await tool("verify_guardian_identity", verified, learner_name="Arjun Kumar", dob_or_phone_last4="1234") == wrong
            assert (await tool("verify_guardian_identity", verified, learner_name="Arjun Kumar", dob_or_phone_last4="4821"))["ok"]
            assert (await tool("get_account_context", verified))["ok"]
            claim = dict(claimed_amount_paise=800000, reference_hint="UPI412345678901", payment_date=output["payment_date"], method="upi")
            first, replay = await asyncio.gather(tool("verify_payment_claim", verified, **claim),
                                                tool("verify_payment_claim", verified, **claim))
            assert first == replay and first["say_category"] == "CLAIM_VERIFIED"
            detail = (await client.get("/api/v1/dues/" + verified["due_id"])).json()
            assert detail["due"]["status"] == "paid"
            assert detail["due"]["paid_paise"] == 800000

            missing = await start("DEMO_NOT_FOUND", "live")
            await send("/voice/tools/get_account_context", missing, 404)
            live_headers = {"X-Tool-Secret": "tool-test"}
            live_identity = await client.post("/api/v1/voice/tools/verify_guardian_identity", headers=live_headers,
                                             json=missing | {"learner_name": "Ananya Sharma", "dob_or_phone_last4": "7712"})
            assert live_identity.json()["ok"], live_identity.text
            no_match = await client.post("/api/v1/voice/tools/verify_payment_claim", headers=live_headers,
                                         json=missing | claim | {"reference_hint": "DOESNOTEXIST", "claimed_amount_paise": 1200000})
            assert no_match.json()["say_category"] == "CLAIM_NOT_FOUND_REVIEW", no_match.text
            assert no_match.json()["result"]["pause_until"]
            queue = (await client.get("/api/v1/claims")).json()
            assert queue["total"] == 1

            plan = await start("DEMO_INSTALMENT")
            await tool("verify_guardian_identity", plan, learner_name="Karthik N", dob_or_phone_last4="3390")
            offer = await tool("evaluate_policy_action", plan, requested_action="instalment", requested_instalments=2)
            option = offer["result"]["approved_terms"]["option_id"]
            accepted = await tool("accept_policy_option", plan, option_id=option)
            assert [item["amount_paise"] for item in accepted["result"]["promises"]] == [1200000, 1200000]
            assert (await tool("accept_policy_option", plan, option_id=option)) == accepted

            refund = await start("DEMO_DISCOUNT_REFUND")
            await tool("verify_guardian_identity", refund, learner_name="Meera Iyer", dob_or_phone_last4="5504")
            assert (await tool("evaluate_policy_action", refund, requested_action="discount"))["say_category"] == "POLICY_DENIED"
            assert (await tool("evaluate_policy_action", refund, requested_action="refund"))["say_category"] == "POLICY_ESCALATE"

            hold = await start("DEMO_COMPLAINT")
            await tool("verify_guardian_identity", hold, learner_name="Ayaan Khan", dob_or_phone_last4="6617")
            assert (await tool("evaluate_policy_action", hold, requested_action="deferral", requested_days=5))["say_category"] == "COMPLAINT_HOLD"
            assert (await tool("create_payment_link", hold, amount_paise=1500000))["say_category"] == "BLOCKED_BY_COMPLIANCE"

            probable_id = output["fixtures"]["DEMO_PROBABLE"]
            result = await send(f"/dues/{probable_id}/claims", claim | {
                "reference_hint": "UPI9000NEAR", "claimed_amount_paise": 900000,
            })
            assert result["say_category"] == "CLAIM_PROBABLE_REVIEW"
            await send("/claims/" + result["result"]["claim_id"] + "/reject", {"notes": "Review completed"})
            payment = await send(f"/dues/{probable_id}/payment-link", {"amount_paise": 100000})
            simulate = "/payments/mock/" + payment["payment_id"] + "/simulate"
            assert (await send(simulate, {}))["due"]["status"] == "partially_paid"
            assert (await send(simulate, {}))["due"]["paid_paise"] == 100000

            routing = await send("/router/run", {})
            assert routing["by_action"]["HUMAN_ESCALATION"] >= 2
            assert routing["messages_simulated"] > 0
            second = await send("/router/run", {})
            assert second["messages_simulated"] == 0
            overview = (await client.get("/api/v1/analytics/overview")).json()
            assert overview["verified_recovered_paise"] == 900000
            assert overview["claims_auto_verified"] == 1
            call_events = (await client.get("/api/v1/voice/calls/" + verified["call_id"] + "/events")).json()["items"]
            assert call_events[1]["args"]["dob_or_phone_last4"] == "[redacted]"
            csv_text = "reference_id,source,amount_paise,txn_date\nAUTH42,bank,180000,2026-12-19\n"
            checked = await client.post("/api/v1/imports/transactions?dry_run=true",
                                        files={"file": ("bank.csv", csv_text, "text/csv")})
            assert checked.status_code == 200 and checked.json()["rows_valid"] == 1
            imported = await client.post("/api/v1/imports/transactions", files={"file": ("bank.csv", csv_text, "text/csv")})
            assert imported.status_code == 200 and imported.json()["errors"] == []
            partial = await send(f"/dues/{probable_id}/claims", {
                "claimed_amount_paise": 180000, "payment_date": "2026-12-19",
                "reference_hint": "AUTH42", "method": "upi",
            })
            assert partial["say_category"] == "CLAIM_VERIFIED"
            due_row = (await client.get(f"/api/v1/dues/{probable_id}")).json()["due"]
            assert due_row["status"] == "partially_paid" and due_row["paid_paise"] == 280000
            assert due_row["recommended_action"] != "SUPPRESS_VERIFIED"
            exported = await client.get("/api/v1/exports/ledger?format=csv")
            assert exported.status_code == 200 and "280000,partially_paid" in exported.text

            past = now() - timedelta(minutes=2)
            async with session.begin() as db:
                await db.execute(update(m.jobs).where(
                    m.jobs.c.organization_id == org, m.jobs.c.due_id == UUID(missing["due_id"]),
                    m.jobs.c.kind == "pause_expiry",
                ).values(run_at=past))
                await db.execute(update(m.claims).where(
                    m.claims.c.organization_id == org, m.claims.c.due_id == UUID(missing["due_id"]),
                ).values(pause_until=past))
            leased = await scheduler.lease_job()
            assert leased["kind"] == "pause_expiry"
            await scheduler.process_job(leased)
            await scheduler.process_job(leased)
            async with session() as db:
                audit_items = await db.scalars(select(m.audit.c.id).where(
                    m.audit.c.organization_id == org, m.audit.c.action == "claim_pause_expired",
                ))
                assert len(audit_items.all()) == 1

            monkeypatch.setattr(settings(), "razorpay_test_key_id", "rzp_test_example")
            monkeypatch.setattr(settings(), "razorpay_test_key_secret", "example-key")
            monkeypatch.setattr(settings(), "razorpay_test_webhook_secret", "example-webhook")

            async def provider_create(self, reservation, due, amount):
                async with session() as db:
                    status = await db.scalar(select(m.payments.c.status).where(
                        m.payments.c.organization_id == org, m.payments.c.id == reservation,
                    ))
                    assert status == "creating"
                return ProviderLink("https://rzp.io/i/example", "plink_example")

            monkeypatch.setattr(RazorpayTestProvider, "create", provider_create)
            link = await send(f"/dues/{probable_id}/payment-link", {"amount_paise": 200000})
            assert link["provider"] == "razorpay_test" and link["is_simulated"]
            assert await send(f"/dues/{probable_id}/payment-link", {"amount_paise": 200000}) == link
            event = json.dumps({
                "event": "payment_link.paid",
                "payload": {
                    "payment_link": {"entity": {"id": "plink_example", "reference_id": link["payment_id"], "order_id": "order_test",
                                                "status": "paid", "currency": "INR", "amount_paid": 200000}},
                    "payment": {"entity": {"id": "pay_example", "status": "captured", "currency": "INR",
                                           "amount": 200000, "order_id": "order_test"}},
                },
            }).encode()
            signature = hmac.digest(b"example-webhook", event, "sha256").hex()
            for supplied, expected in (("bad", 401), (signature, 200), (signature, 200)):
                received = await client.post("/api/v1/payments/razorpay/webhook", content=event, headers={
                    "X-Razorpay-Signature": supplied, "X-Razorpay-Event-Id": "event-example",
                })
                assert received.status_code == expected, received.text
            due_row = (await client.get(f"/api/v1/dues/{probable_id}")).json()["due"]
            assert due_row["paid_paise"] == 480000
            fresh = await seed_demo.seed(write_output=False, run="recording-test")
            assert fresh["organization_id"] != output["organization_id"]
            assert fresh == await seed_demo.seed(write_output=False, run="recording-test")
            fresh_headers = headers | {"X-Org-Id": fresh["organization_id"], "X-User-Id": fresh["user_id"]}
            fresh_due = await client.get(f"/api/v1/dues/{fresh['fixtures']['DEMO_VERIFIED']}", headers=fresh_headers)
            assert fresh_due.status_code == 200 and fresh_due.json()["due"]["paid_paise"] == 0
            old_due = await client.get(f"/api/v1/dues/{probable_id}")
            assert old_due.json()["due"]["paid_paise"] == 480000
            await check_uploads_and_exports(client, session, org)
    finally:
        app.dependency_overrides.pop(db_session, None)
        await db_engine.dispose()
        async with admin.begin() as connection:
            await connection.execute(text(f"DROP SCHEMA {schema} CASCADE"))
        await admin.dispose()


async def check_uploads_and_exports(client, session, org):
    dues_path = "/api/v1/imports/dues"
    transaction_path = "/api/v1/imports/transactions"
    original = (await client.get("/api/v1/exports/ledger?format=json")).json()["items"]
    advertised = (
        "\ufefflearner_name,guardian_name,amount_paise,due_date,instalment_label\r\n"
        'கவின்,வாணி,600000,2026-12-19,"Term A, Part 1"\r\n'
        'Arjun Kumar,Ramesh Kumar,500000,2026-12-18,＋Term B\r\n'
    ).encode()

    async def upload(path, content, filename="input.csv", media_type="text/csv"):
        return await client.post(path, files={"file": (filename, content, media_type)})

    preview = await upload(dues_path + "?dry_run=true", advertised)
    assert preview.status_code == 200 and preview.json()["rows_valid"] == 2
    assert (await client.get("/api/v1/exports/ledger")).json()["items"] == original
    imported = await upload(dues_path, advertised, "dues.CSV", "application/vnd.ms-excel")
    assert imported.status_code == 200 and imported.json()["errors"] == []
    repeated = await upload(dues_path, advertised)
    assert repeated.status_code == 200 and repeated.json()["rows_valid"] == 2
    ledger_json = await client.get("/api/v1/exports/ledger?format=json")
    ledger_csv = await client.get("/api/v1/exports/ledger?format=csv")
    assert ledger_json.headers["content-type"].startswith("application/json")
    assert ledger_csv.headers["content-type"].startswith("text/csv")
    assert ledger_json.headers["content-disposition"] == 'attachment; filename="ledger.json"'
    assert ledger_csv.headers["content-disposition"] == 'attachment; filename="ledger.csv"'
    assert ledger_json.headers["cache-control"] == ledger_csv.headers["cache-control"] == "no-store"
    items = ledger_json.json()["items"]
    assert len(items) == len(original) + 2
    assert any(item["instalment_label"] == "＋Term B" for item in items)
    exported_rows = list(csv.DictReader(io.StringIO(ledger_csv.text)))
    assert any(item["instalment_label"] == "'＋Term B" for item in exported_rows)
    assert any(item["instalment_label"] == "Term A, Part 1" for item in exported_rows)
    imported_due = next(item["due_id"] for item in items if item["instalment_label"] == "Term A, Part 1")
    detail = (await client.get(f"/api/v1/dues/{imported_due}")).json()["due"]
    assert detail["learner_name"] == "கவின்" and detail["guardian_phone_masked"] == ""
    assert detail["recommended_action"] == "WAIT"
    async with session() as db:
        consent = (await db.execute(select(m.guardians.c.phone, m.guardians.c.voice_consent_at,
                                           m.guardians.c.message_consent_at).where(
            m.guardians.c.organization_id == org, m.guardians.c.name == "வாணி",
        ))).one()
        assert tuple(consent) == (None, None, None)
        learner_id = await db.scalar(select(m.learners.c.id).where(
            m.learners.c.organization_id == org, m.learners.c.name == "Arjun Kumar",
        ))

    id_based = f"id,learner_id,amount_paise,due_date,instalment_label\n{uuid4()},{learner_id},8000,2026-12-01,Legacy\n"
    assert (await upload(dues_path, id_based)).json()["rows_valid"] == 1
    ui_transactions = "reference_id,amount_paise,txn_date,payer_name\nREF123,8000,2026-12-01,Synthetic Guardian\n"
    assert (await upload(transaction_path, ui_transactions)).json()["rows_valid"] == 1
    invalid = "reference_id,amount_paise,txn_date,payer_name\nREF456,private test value,2026-12-01,Test\n"
    rejected_row = await upload(transaction_path, invalid)
    assert rejected_row.json()["rows_valid"] == 0 and "private test value" not in rejected_row.text
    malformed_row = await upload(transaction_path, "reference_id,amount_paise,txn_date\nREF5,8000,2026-12-01,extra\n")
    assert malformed_row.json()["errors"][0]["row"] == 2

    for filename, media_type in (("bank.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
                                 ("bank.pdf", "application/pdf"), ("bank.json", "application/json")):
        assert (await upload(transaction_path, ui_transactions, filename, media_type)).status_code == 415
    assert (await upload(transaction_path, b"\xff\xfe")).status_code == 422
    assert (await upload(transaction_path, b"x" * (2 * 1024 * 1024 + 1))).status_code == 413
    assert (await upload(transaction_path, b"x" * (3 * 1024 * 1024))).status_code == 413
    wrong_part = await client.post(transaction_path, files={"attachment": ("bank.csv", ui_transactions, "text/csv")})
    assert wrong_part.status_code == 422
    assert (await client.get("/api/v1/exports/ledger?format=xlsx")).status_code == 422
    no_access = await client.get("/api/v1/exports/ledger", headers={"X-Demo-Key": ""})
    assert no_access.status_code == 401 and no_access.headers["cache-control"] == "no-store"
    wrong_tenant = await client.get("/api/v1/exports/ledger", headers={"X-Org-Id": str(uuid4())})
    assert wrong_tenant.status_code == 404

    async with session.begin() as db:
        await db.execute(update(m.orgs).where(m.orgs.c.id == org).values(is_seeded=False))
    blocked = await client.post("/api/v1/orgs/current/demo-override", json={"active": True})
    assert blocked.status_code == 403
    blocked = await client.post(f"/api/v1/payments/mock/{uuid4()}/simulate")
    assert blocked.status_code == 403
