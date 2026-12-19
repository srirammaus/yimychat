"""Tenant-bound encrypted Instagram sessions."""
from alembic import op
import sqlalchemy as sa

revision = "007_instagram"
down_revision = "006_identity"


def upgrade():
    op.create_table("instagram_sessions",
        sa.Column("connection_id", sa.Uuid, primary_key=True),
        sa.Column("workspace_id", sa.Uuid, nullable=False),
        sa.Column("application_id", sa.Uuid, nullable=False),
        sa.Column("ciphertext", sa.LargeBinary, nullable=False),
        sa.Column("connected_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_sync_at", sa.DateTime(timezone=True)),
        sa.ForeignKeyConstraint(["workspace_id", "application_id", "connection_id"],
            ["connections.workspace_id", "connections.application_id", "connections.id"], ondelete="CASCADE"))
    op.execute("ALTER TABLE instagram_sessions ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY instagram_scope ON instagram_sessions TO yimy_tenant
        USING (workspace_id = nullif(current_setting('yimy.workspace_id',true),'')::uuid)""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON instagram_sessions TO yimy_tenant")
    op.create_index("instagram_per_app", "connections", ["application_id"], unique=True,
                    postgresql_where=sa.text("provider='instagrapi' AND status <> 'ARCHIVED'"))
    op.create_index("instagram_active_account", "connections", ["provider_account_id"], unique=True,
                    postgresql_where=sa.text("provider='instagrapi' AND status NOT IN ('ARCHIVED','DISCONNECTED')"))


def downgrade():
    op.drop_index("instagram_active_account", table_name="connections")
    op.drop_index("instagram_per_app", table_name="connections")
    op.drop_table("instagram_sessions")
