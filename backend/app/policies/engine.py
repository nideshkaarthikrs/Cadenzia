from datetime import timedelta


def evaluate(policy, due, has_complaint, already_deferred, request, today):
    action = request.requested_action
    amount = due["amount_paise"] - due["paid_paise"]
    if has_complaint and policy["hold_on_open_high_priority_complaint"]:
        return "COMPLAINT_HOLD", [], "The accounts team will follow up about the open complaint."
    if action in policy["always_human_request_types"]:
        return "POLICY_ESCALATE", [], "A member of the accounts team will review this request."
    if action == "discount" and not policy["allow_discount_by_ai"]:
        return "POLICY_DENIED", [], "I can ask the accounts team to review your discount request."
    if amount <= 0 or due["status"] not in ("open", "partially_paid"):
        return "POLICY_DENIED", [], "There is no balance eligible for a payment plan."
    if action == "discount" and request.requested_amount_paise and request.requested_amount_paise <= amount:
        return "POLICY_OFFER", [], "This discount is within policy. The accounts team will confirm it."
    if action == "instalment":
        parts = request.requested_instalments or 2
        days = policy["max_ptp_days"]
        if amount < max(policy["min_amount_for_instalments_paise"], parts) or parts > min(policy["max_instalment_parts"], days):
            return "POLICY_DENIED", [], "This balance is outside our instalment policy."
        share, remainder = divmod(amount, parts)
        return "POLICY_OFFER", [
            {"amount_paise": share + (remainder if index == parts else 0),
             "due_date": (today + timedelta(days=index * days // parts)).isoformat()}
            for index in range(1, parts + 1)
        ], "I can offer a payment plan in instalments."
    if action == "deferral":
        days = request.requested_days
        if days is None or already_deferred or days > policy["max_deferral_days"]:
            return "POLICY_DENIED", [], "This request is outside our deferral policy."
        return "POLICY_OFFER", [{"amount_paise": amount, "due_date": (today + timedelta(days=days)).isoformat()}], "I can offer more time to pay."
    if action == "late_fee_waiver" and request.requested_amount_paise and request.requested_amount_paise <= policy["max_late_fee_waiver_paise"]:
        return "POLICY_OFFER", [], "This waiver amount is within policy. The accounts team will confirm it."
    return "POLICY_ESCALATE", [], "The accounts team can review this adjustment."
