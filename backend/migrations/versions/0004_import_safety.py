"""Support import-only contacts and restrict direct table exposure."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

TABLES = (
    "organizations", "users", "guardians", "programs", "learners", "fee_dues",
    "learner_records", "organization_policies", "authorized_transactions", "payment_claims",
    "claim_match_candidates", "channel_decisions", "call_records", "call_events",
    "communications", "payment_records", "promises_to_pay", "escalations",
    "scheduled_jobs", "audit_logs", "webhook_events", "benchmark_runs", "policy_options", "rate_limits",
)


def upgrade():
    op.alter_column("guardians", "phone", existing_type=sa.String(30), nullable=True)
    op.alter_column("learners", "dob", existing_type=sa.Date(), nullable=True)
    for table in TABLES:
        op.execute(sa.text(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY"))


def downgrade():
    # Preserve imported rows. Empty contact values are not valid identity evidence.
    op.execute("UPDATE guardians SET phone = '' WHERE phone IS NULL")
    op.execute("UPDATE learners SET dob = 'infinity' WHERE dob IS NULL")
    op.alter_column("learners", "dob", existing_type=sa.Date(), nullable=False)
    op.alter_column("guardians", "phone", existing_type=sa.String(30), nullable=False)
    for table in TABLES:
        op.execute(sa.text(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY"))
