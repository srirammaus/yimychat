"""Account binding, pause timestamps and durable notification history."""
from alembic import op
import sqlalchemy as sa

revision = "006_identity"
down_revision = "005_flow_capabilities"


def upgrade():
    for name in ("display_phone", "detected_account_id"):
        op.add_column("connections", sa.Column(name, sa.Text))
    for name in ("verified_at", "disconnected_at"):
        op.add_column("connections", sa.Column(name, sa.DateTime(timezone=True)))
    op.add_column("connections", sa.Column("identity_status", sa.Text, nullable=False, server_default="pending"))
    op.execute("""UPDATE connections SET identity_status='legacy', disconnected_at=now(),
                status=CASE WHEN status='WORKING' THEN 'VERIFY' ELSE status END WHERE provider='waha'""")
    op.create_table("worker_health", sa.Column("id", sa.Integer, primary_key=True),
                    sa.Column("last_seen", sa.DateTime(timezone=True), nullable=False))
    op.create_table("connection_events",
        sa.Column("id", sa.Uuid, primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("workspace_id", sa.Uuid, nullable=False),
        sa.Column("connection_id", sa.Uuid, nullable=False),
        sa.Column("actor_id", sa.Uuid),
        sa.Column("status", sa.Text, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("emailed_at", sa.DateTime(timezone=True)))
    op.create_index("events_by_workspace", "connection_events", ["workspace_id", "created_at"])
    op.execute("ALTER TABLE connection_events ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY event_scope ON connection_events TO yimy_tenant
                USING (workspace_id = nullif(current_setting('yimy.workspace_id', true), '')::uuid)""")
    op.execute("GRANT SELECT, INSERT ON connection_events TO yimy_tenant")


def downgrade():
    op.drop_table("worker_health")
    op.drop_table("connection_events")
    for name in ("identity_status", "display_phone", "detected_account_id", "verified_at", "disconnected_at"):
        op.drop_column("connections", name)
