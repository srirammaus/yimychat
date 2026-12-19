"""Keep the effective channel contract with each immutable flow version."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "005_flow_capabilities"
down_revision = "004_seed_superadmin"


def upgrade():
    # Historical versions predate capability tracking. Their true settings are unknown.
    op.add_column("flow_versions", sa.Column("capability_snapshot", JSONB, nullable=True))


def downgrade():
    op.drop_column("flow_versions", "capability_snapshot")
