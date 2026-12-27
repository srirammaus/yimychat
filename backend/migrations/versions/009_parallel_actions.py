"""Persistent business operations, scoped by workspace and application."""
from alembic import op
import sqlalchemy as sa

revision = "009_parallel_actions"
down_revision = "008_channel_access"


def upgrade():
    op.execute("""
    CREATE TABLE action_groups (
        id uuid PRIMARY KEY, workspace_id uuid NOT NULL, application_id uuid NOT NULL,
        run_id uuid NOT NULL, revision integer NOT NULL, node_id text NOT NULL,
        wait_node text, account text NOT NULL, expected integer NOT NULL CHECK(expected BETWEEN 1 AND 4),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(), deadline timestamptz NOT NULL,
        outcome text, finished_at timestamptz, resumed_at timestamptz,
        UNIQUE(workspace_id, application_id, id), UNIQUE(run_id,revision,node_id),
        FOREIGN KEY(workspace_id, application_id,run_id) REFERENCES runs(workspace_id,application_id,id)
    )""")
    op.execute("ALTER TABLE action_groups ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY group_scope ON action_groups TO yimy_tenant
        USING (workspace_id = nullif(current_setting('yimy.workspace_id',true),'')::uuid)""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON action_groups TO yimy_tenant")
    op.execute("""ALTER TABLE action_calls
        ADD COLUMN group_id uuid, ADD COLUMN lane integer, ADD COLUMN result_key text,
        ADD COLUMN definition jsonb, ADD COLUMN due_at timestamptz DEFAULT clock_timestamp(),
        ADD COLUMN lease_token uuid, ADD COLUMN lease_until timestamptz,
        ADD COLUMN attempts integer NOT NULL DEFAULT 0, ADD COLUMN finished_at timestamptz,
        ADD COLUMN error_code text,
        ADD UNIQUE(group_id,lane),
        ADD FOREIGN KEY(workspace_id,application_id,group_id)
            REFERENCES action_groups(workspace_id,application_id,id)""")
    op.create_index("action_due", "action_calls", ["status","due_at"])
    op.create_index("pending_groups", "action_groups", ["deadline"], postgresql_where=sa.text("outcome IS NULL"))
    op.add_column("messages", sa.Column("during_action", sa.Boolean, nullable=False, server_default="false"))


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT EXISTS(SELECT 1 FROM action_groups WHERE outcome IS NULL OR (wait_node IS NOT NULL AND resumed_at IS NULL))")):
        raise RuntimeError("Drain or reconcile all actions before downgrade")
    op.drop_column("messages","during_action")
    op.drop_index("action_due", table_name="action_calls")
    for key in ("group_id","lane","result_key","definition","due_at","lease_token","lease_until","attempts","finished_at","error_code"):
        op.drop_column("action_calls",key)
    op.drop_table("action_groups")
