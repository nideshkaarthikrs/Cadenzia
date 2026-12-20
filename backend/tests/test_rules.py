from datetime import date
from types import SimpleNamespace

from app.core import DEFAULT_POLICY
from app.policies.engine import evaluate
from app.services.claims import classify, score
from app.services.routing import choose

TODAY = date(2026, 12, 20)


def test_claim_exact_unique_and_tolerance():
    tx = dict(reference_id=" UPI 42 ", txn_date=TODAY, payer_name="Guardian K", payer_phone="9800000000", amount_paise=800000)
    args = SimpleNamespace(reference_hint="upi42", payment_date=TODAY, claimed_amount_paise=800000)
    breakdown = score(tx, args, ("Guardian K", "Learner K"), "9800000000", 100)
    assert breakdown == {"reference": 60, "amount": 25, "date": 10, "phone": 10, "name": 5}
    points = sum(breakdown.values())
    assert classify([(tx, points, breakdown)], 800000, 1000000, True) == "verified"
    assert classify([(tx, points, breakdown)] * 2, 800000, 1000000, True) == "probable"
    assert classify([(tx, points, breakdown)], 800050, 1000000, True) == "probable"
    assert classify([(tx, points, breakdown)], 800000, 1000000, False) == "probable"
    assert classify([], 800000, 1000000, True) == "not_found"


def test_instalment_paise_and_complaint_priority():
    due = dict(amount_paise=2400001, paid_paise=0, status="open")
    request = SimpleNamespace(requested_action="instalment", requested_instalments=2)
    category, terms, _ = evaluate(DEFAULT_POLICY, due, False, False, request, TODAY)
    assert category == "POLICY_OFFER"
    assert [item["amount_paise"] for item in terms] == [1200000, 1200001]
    assert evaluate(DEFAULT_POLICY, due, True, False, request, TODAY)[0] == "COMPLAINT_HOLD"
    request.requested_action = "discount"
    assert evaluate(DEFAULT_POLICY, due, False, False, request, TODAY)[0] == "POLICY_DENIED"
    request.requested_action = "refund"
    assert evaluate(DEFAULT_POLICY, due, False, False, request, TODAY)[0] == "POLICY_ESCALATE"


def test_terminal_routing_before_voice_fallback():
    values = dict(status="partially_paid", opted_out=False, pause=None, escalated=False, active_promise=None,
                  broken=False, missed=3, reminders=3, replied=False, allowed=True, today=TODAY)
    assert choose(**values)[0] == "HUMAN_ESCALATION"
    assert choose(**(values | {"missed": 0}))[0] == "AI_VOICE_CALL"
    assert choose(**(values | {"pause": "complaint_hold", "escalated": True}))[0] == "HUMAN_ESCALATION"
    assert choose(**(values | {"pause": "claim_pending"}))[0] == "WAIT"
