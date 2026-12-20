#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
api="${API_BASE_URL:-http://127.0.0.1:8000/api/v1}"
python="${PYTHON:-python}"
: "${DEMO_ACCESS_KEY:?Set DEMO_ACCESS_KEY in your shell}"
: "${DEMO_ORG_ID:=$("$python" -c 'import json; print(json.load(open("seed_output.json"))["organization_id"])')}"
: "${DEMO_USER_ID:=$("$python" -c 'import json; print(json.load(open("seed_output.json"))["user_id"])')}"
date_paid="$("$python" -c 'import json; print(json.load(open("seed_output.json"))["payment_date"])')"

request() {
    curl --silent --show-error --fail-with-body -H "Content-Type: application/json" \
      -H "X-Org-Id: $DEMO_ORG_ID" -H "X-User-Id: $DEMO_USER_ID" -H "X-Demo-Key: $DEMO_ACCESS_KEY" \
      "$api/$1" --data "$2"
}

field() {
    "$python" -c 'import json,sys; obj=json.load(sys.stdin); path=sys.argv[1].split(".");
for key in path: obj=obj[key]
print(obj)' "$1"
}

expect() {
    local expected="$1" result="$2"
    local actual
    actual="$(field say_category <<<"$result")"
    if [[ "$actual" != "$expected" ]]; then
        printf 'Expected %s, received %s\n' "$expected" "$result" >&2
        return 1
    fi
    printf '%s\n' "$actual"
}

start() {
    due="$("$python" -c 'import json,sys; print(json.load(open("seed_output.json"))["fixtures"][sys.argv[1]])' "$1")"
    if [[ "${DEMO_LOCAL_CALLS:-0}" == 1 ]]; then
        call="$("$python" scripts/start_mock_call.py "$DEMO_ORG_ID" "$DEMO_USER_ID" "$due")"
    else
        local session
        session="$(request voice/sessions "{\"due_id\":\"$due\",\"mode\":\"mock\"}")"
        call="$(field call_id <<<"$session")"
    fi
    expect IDENTITY_OK "$(tool verify_guardian_identity "\"learner_name\":\"$2\",\"dob_or_phone_last4\":\"$3\"")"
}

tool() {
    request "voice/tools/$1" "{\"call_id\":\"$call\",\"due_id\":\"$due\",$2}"
}

original="$(curl --silent --show-error --fail-with-body -H "X-Org-Id: $DEMO_ORG_ID" \
    -H "X-User-Id: $DEMO_USER_ID" -H "X-Demo-Key: $DEMO_ACCESS_KEY" "$api/orgs/current" | field demo_override_active)"
cleanup() {
    if [[ "$original" == "False" ]]; then
        request orgs/current/demo-override '{"active":false}' >/dev/null
    fi
}
trap cleanup EXIT
request orgs/current/demo-override '{"active":true}' >/dev/null

start DEMO_VERIFIED "Arjun Kumar" 4821
expect CLAIM_VERIFIED "$(tool verify_payment_claim "\"claimed_amount_paise\":800000,\"reference_hint\":\"UPI412345678901\",\"payment_date\":\"$date_paid\",\"method\":\"upi\"")"

start DEMO_NOT_FOUND "Ananya Sharma" 7712
expect CLAIM_NOT_FOUND_REVIEW "$(tool verify_payment_claim "\"claimed_amount_paise\":1200000,\"reference_hint\":\"NO_MATCH\",\"payment_date\":\"$date_paid\",\"method\":\"upi\"")"

start DEMO_INSTALMENT "Karthik N" 3390
offer="$(tool evaluate_policy_action '"requested_action":"instalment","requested_instalments":2')"
expect POLICY_OFFER "$offer"
option="$(field result.approved_terms.option_id <<<"$offer")"
expect PTP_CONFIRMED "$(tool accept_policy_option "\"option_id\":\"$option\"")"

start DEMO_DISCOUNT_REFUND "Meera Iyer" 5504
expect POLICY_DENIED "$(tool evaluate_policy_action '"requested_action":"discount","requested_amount_paise":540000')"
expect POLICY_ESCALATE "$(tool evaluate_policy_action '"requested_action":"refund"')"

start DEMO_COMPLAINT "Ayaan Khan" 6617
expect COMPLAINT_HOLD "$(tool evaluate_policy_action '"requested_action":"deferral","requested_days":5')"
printf 'All five backend scenarios passed.\n'
