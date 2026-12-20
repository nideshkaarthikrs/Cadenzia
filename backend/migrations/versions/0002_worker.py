"""Add the worker lease state and request counters."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("scheduled_jobs", sa.Column("attempts", sa.Integer(), server_default="0", nullable=False))
    op.alter_column("scheduled_jobs", "attempts", server_default=None)
    op.add_column("scheduled_jobs", sa.Column("lease_until", sa.DateTime(timezone=True)))
    op.add_column("scheduled_jobs", sa.Column("lease_token", sa.Uuid()))
    op.add_column("scheduled_jobs", sa.Column("subject_id", sa.Uuid()))
    op.create_table(
        "rate_limits",
        sa.Column("scope", sa.String(100), primary_key=True),
        sa.Column("window_start", sa.DateTime(timezone=True), primary_key=True),
        sa.Column("hits", sa.Integer(), nullable=False),
    )


def downgrade():
    op.drop_table("rate_limits")
    for column in ("subject_id", "lease_token", "lease_until", "attempts"):
        op.drop_column("scheduled_jobs", column)
