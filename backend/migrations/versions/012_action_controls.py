"""Keep disabled actions and their execution history."""
from alembic import op
import sqlalchemy as sa

revision = "012_action_controls"
down_revision = "011_ai_credentials"


def upgrade():
    op.add_column("business_actions", sa.Column("enabled", sa.Boolean, nullable=False, server_default=sa.true()))


def downgrade():
    op.drop_column("business_actions", "enabled")
