"""Channel defaults and workspace overrides."""
from alembic import op
import sqlalchemy as sa

revision = "008_channel_access"
down_revision = "007_instagram"


def upgrade():
    defaults = op.create_table("channel_defaults",
        sa.Column("key", sa.Text, primary_key=True),
        sa.Column("enabled", sa.Boolean, nullable=False))
    op.bulk_insert(defaults, [{"key": key, "enabled": enabled} for key, enabled in [
        ("whatsapp.waha", True), ("instagram.instagrapi", True),
        ("whatsapp.meta", False), ("instagram.meta", False), ("messenger.meta", False)]])
    op.create_table("channel_overrides",
        sa.Column("workspace_id", sa.Uuid, sa.ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("key", sa.Text, sa.ForeignKey("channel_defaults.key"), primary_key=True),
        sa.Column("enabled", sa.Boolean, nullable=False))
    op.execute("ALTER TABLE channel_overrides ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY channel_scope ON channel_overrides FOR SELECT TO yimy_tenant
        USING (workspace_id = nullif(current_setting('yimy.workspace_id',true),'')::uuid)""")
    op.execute("GRANT SELECT ON channel_defaults, channel_overrides TO yimy_tenant")


def downgrade():
    op.drop_table("channel_overrides")
    op.drop_table("channel_defaults")
