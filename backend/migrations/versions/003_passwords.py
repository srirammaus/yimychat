import sqlalchemy as sa
from alembic import op

revision = "003_passwords"
down_revision = "002_sessions"


def upgrade():
    op.create_table("passwords",
        sa.Column("user_id", sa.Uuid, sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("salt", sa.LargeBinary, nullable=False),
        sa.Column("password_hash", sa.LargeBinary, nullable=False))


def downgrade():
    op.drop_table("passwords")
