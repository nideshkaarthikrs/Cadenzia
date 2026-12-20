"""Store the Razorpay test link identifier for webhook reconciliation."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("payment_records", sa.Column("external_link_id", sa.String(120)))


def downgrade():
    op.drop_column("payment_records", "external_link_id")
