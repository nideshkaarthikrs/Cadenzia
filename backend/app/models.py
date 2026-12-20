from uuid import uuid4

from sqlalchemy import (
    BigInteger, Boolean, CheckConstraint, Column, Date, DateTime, ForeignKey,
    ForeignKeyConstraint, Index, Integer, MetaData, String, Table, Text,
    Time, UniqueConstraint, Uuid, func,
)
from sqlalchemy.dialects.postgresql import JSONB

metadata = MetaData()


def col(name, kind, *, optional=False, default=None):
    return Column(name, kind, nullable=optional, default=default)


def money(name, default=None):
    return Column(name, BigInteger, CheckConstraint(f"{name} >= 0"), nullable=False, default=default)


def timestamp(name):
    return col(name, DateTime(timezone=True), optional=True)


def ref(name, target, optional=False):
    return col(name, Uuid, optional=optional)


def table(table_name, *fields, links=(), constraints=(), scoped=True):
    identity = [Column("id", Uuid, primary_key=True, default=uuid4)]
    indexes = []
    if scoped:
        identity.append(Column("organization_id", Uuid, ForeignKey("organizations.id"), nullable=False))
        indexes.append(UniqueConstraint("organization_id", "id"))
        names = {field.name for field in fields}
        for name in ("status", "guardian_id", "reference_id"):
            if name in names:
                indexes.append(Index(f"ix_{table_name}_org_{name}", "organization_id", name))
    references = [
        ForeignKeyConstraint(["organization_id", field], [f"{target}.organization_id", f"{target}.id"])
        for field, target in links
    ]
    return Table(
        table_name, metadata, *identity,
        Column("created_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
        *fields, *indexes, *references, *constraints,
    )


orgs = table(
    "organizations", col("name", String(200)), col("org_type", String(32)),
    col("timezone", String(64)), col("window_start", Time), col("window_end", Time),
    col("demo_override_active", Boolean, default=False), col("frequency_caps", JSONB),
    col("is_seeded", Boolean, default=False), col("grievance_contact", String(200)),
    scoped=False,
)
users = table("users", col("name", String(200)))
guardians = table(
    "guardians", col("name", String(200)), col("phone", String(30), optional=True),
    col("preferred_language", String(2)), timestamp("voice_consent_at"),
    timestamp("message_consent_at"), col("opted_out", Boolean, default=False),
)
programs = table(
    "programs", col("name", String(200)), col("exam_date", Date),
    col("term_start", Date), col("term_end", Date),
)
learners = table(
    "learners", ref("guardian_id", "guardians"), ref("program_id", "programs"),
    col("name", String(200)), col("dob", Date, optional=True),
    links=(("guardian_id", "guardians"), ("program_id", "programs")),
)
dues = table(
    "fee_dues", ref("learner_id", "learners"), ref("guardian_id", "guardians"),
    col("instalment_label", String(120)), money("amount_paise"), money("paid_paise", 0),
    col("due_date", Date), col("status", String(30)), col("pause_reason", String(32), optional=True),
    timestamp("pause_until"), col("existing_payment_link", Text, optional=True),
    col("reminder_count", Integer, default=0), timestamp("last_contacted_at"),
    col("guardian_replied", Boolean, default=False),
    links=(("learner_id", "learners"), ("guardian_id", "guardians")),
    constraints=(CheckConstraint("paid_paise <= amount_paise"),),
)
records = table(
    "learner_records", ref("learner_id", "learners"), col("record_type", String(32)),
    col("status", String(32)), col("priority", String(20)), col("summary", Text),
    links=(("learner_id", "learners"),),
)
policies = table("organization_policies", col("settings", JSONB), constraints=(UniqueConstraint("organization_id"),))
transactions = table(
    "authorized_transactions", col("reference_id", String(150)), col("source", String(40)),
    money("amount_paise"), col("txn_date", Date), col("payer_name", String(200), optional=True),
    col("payer_phone", String(30), optional=True), ref("matched_due_id", "fee_dues", True),
    links=(("matched_due_id", "fee_dues"),),
    constraints=(UniqueConstraint("organization_id", "source", "reference_id"),
                 Index("ix_txn_org_amount_date", "organization_id", "amount_paise", "txn_date")),
)


def due_table(table_name, *fields, links=(), constraints=()):
    return table(
        table_name, ref("due_id", "fee_dues"), *fields,
        links=(("due_id", "fee_dues"), *links), constraints=constraints,
    )


claims = due_table(
    "payment_claims", money("claimed_amount_paise"), col("claimed_reference", String(150), optional=True),
    col("claimed_date", Date), col("claimed_method", String(40)), col("status", String(24)),
    col("confidence_score", Integer), col("auto_verified", Boolean, default=False),
    timestamp("pause_until"), col("notes", Text, optional=True),
)
candidates = table(
    "claim_match_candidates", ref("claim_id", "payment_claims"),
    ref("transaction_id", "authorized_transactions"), col("score", Integer), col("breakdown", JSONB),
    links=(("claim_id", "payment_claims"), ("transaction_id", "authorized_transactions")),
    constraints=(UniqueConstraint("claim_id", "transaction_id"),),
)
decisions = due_table(
    "channel_decisions", col("recommended_action", String(32)), col("rule_name", String(64)),
    col("rationale", Text), money("estimated_cost_paise"), money("fixed_voice_baseline_paise"),
    col("priority_score", BigInteger), col("compliance", JSONB),
)
calls = due_table(
    "call_records", ref("guardian_id", "guardians"), col("mode", String(8)),
    col("identity_verified", Boolean, default=False), col("identity_attempts", Integer, default=0),
    timestamp("ended_at"), col("duration_seconds", Integer, optional=True),
    col("language_detected", String(2), optional=True), col("transcript", JSONB, optional=True),
    col("outcome_code", String(64), optional=True), col("provider_conversation_id", String(150), optional=True),
    links=(("guardian_id", "guardians"),),
    constraints=(CheckConstraint("identity_attempts BETWEEN 0 AND 2"), CheckConstraint("mode IN ('live','mock')")),
)
events = table(
    "call_events", ref("call_id", "call_records"), col("seq", Integer),
    col("tool", String(64)), col("args_json", JSONB), col("result_json", JSONB),
    col("say_category", String(64)), col("compliance_json", JSONB), col("db_changes_json", JSONB),
    col("request_key", String(256), optional=True), col("fingerprint", String(64), optional=True),
    links=(("call_id", "call_records"),), constraints=(UniqueConstraint("call_id", "seq"),),
)
Index("uq_call_tool_request", events.c.call_id, events.c.tool, events.c.request_key, unique=True)
communications = due_table(
    "communications", ref("guardian_id", "guardians"), col("channel", String(24)),
    col("message", Text), col("is_simulated", Boolean), links=(("guardian_id", "guardians"),),
)
payments = due_table(
    "payment_records", money("amount_paise"), col("provider", String(30)), col("url", Text, optional=True),
    col("status", String(24)), col("is_simulated", Boolean), ref("transaction_id", "authorized_transactions", True),
    col("external_link_id", String(120), optional=True),
    links=(("transaction_id", "authorized_transactions"),),
    constraints=(UniqueConstraint("transaction_id"),),
)
promises = due_table(
    "promises_to_pay", money("amount_paise"), col("promised_date", Date), col("status", String(20)),
)
escalations = due_table(
    "escalations", ref("call_id", "call_records", True), col("reason_code", String(32)), col("summary", Text),
    col("priority", String(16)), col("status", String(20)), col("notes", Text, optional=True),
    links=(("call_id", "call_records"),),
)
jobs = due_table(
    "scheduled_jobs", col("kind", String(32)), col("status", String(24)), col("run_at", DateTime(timezone=True)),
    col("attempts", Integer, default=0), timestamp("lease_until"),
    col("lease_token", Uuid, optional=True), col("subject_id", Uuid, optional=True),
    constraints=(Index("ix_jobs_status_run_at", "status", "run_at"),),
)
audit = table(
    "audit_logs", col("actor_type", String(20)), col("actor_id", Uuid, optional=True),
    col("action", String(64)), col("entity_type", String(64)), col("entity_id", Uuid),
    col("details", JSONB),
)
webhooks = table("webhook_events", Column("external_event_id", String(200), nullable=False, unique=True), col("payload", JSONB))
benchmarks = table("benchmark_runs", col("metrics", JSONB))
options = due_table(
    "policy_options", ref("call_id", "call_records"), col("kind", String(32)), col("terms", JSONB),
    timestamp("accepted_at"), links=(("call_id", "call_records"),),
)
rate_limits = Table(
    "rate_limits", metadata, Column("scope", String(100), primary_key=True),
    Column("window_start", DateTime(timezone=True), primary_key=True), col("hits", Integer),
)
