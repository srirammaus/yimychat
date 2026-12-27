"""Superadmin-managed services. Tenant sessions can read scoped definitions only."""
from alembic import op

revision = "014_action_registry"
down_revision = "013_instagram_meta"


def upgrade():
    op.execute("""CREATE TABLE business_action_registry (
        id uuid PRIMARY KEY, workspace_id uuid NOT NULL, application_id uuid NOT NULL,
        action_key text NOT NULL, spec jsonb NOT NULL, encrypted_token text NOT NULL,
        enabled boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE(application_id,action_key),
        FOREIGN KEY(workspace_id,application_id) REFERENCES applications(workspace_id,id) ON DELETE CASCADE)""")
    op.execute("ALTER TABLE business_action_registry ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY registry_scope ON business_action_registry FOR SELECT TO yimy_tenant
        USING(workspace_id=nullif(current_setting('yimy.workspace_id',true),'')::uuid)""")
    op.execute("""GRANT SELECT(id, workspace_id, application_id, action_key, spec, enabled)
        ON business_action_registry TO yimy_tenant""")


def downgrade():
    op.execute("DROP TABLE business_action_registry")
