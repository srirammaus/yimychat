"""Official Instagram via Meta Unified Login."""
from alembic import op

revision = "013_instagram_meta"
down_revision = "012_action_controls"


def upgrade():
    op.execute("""CREATE TABLE meta_ig_login (
        state_hash text PRIMARY KEY, session_hash text NOT NULL, workspace_id uuid NOT NULL,
        application_id uuid NOT NULL, expires_at timestamptz NOT NULL, ticket_hash text UNIQUE,
        ciphertext text, FOREIGN KEY(workspace_id,application_id) REFERENCES applications(workspace_id,id) ON DELETE CASCADE)""")
    op.execute("""CREATE TABLE meta_ig_tokens (
        connection_id uuid PRIMARY KEY, workspace_id uuid NOT NULL, application_id uuid NOT NULL,
        ciphertext text NOT NULL, expires_at timestamptz,
        FOREIGN KEY(workspace_id,application_id,connection_id) REFERENCES connections(workspace_id,application_id,id)
        ON DELETE CASCADE)""")
    op.execute("ALTER TABLE meta_ig_tokens ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY meta_ig_scope ON meta_ig_tokens TO yimy_tenant
        USING(workspace_id=nullif(current_setting('yimy.workspace_id',true),'')::uuid)""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON meta_ig_tokens TO yimy_tenant")
    op.execute("""CREATE UNIQUE INDEX meta_ig_app ON connections(application_id)
        WHERE provider='meta' AND channel='instagram' AND status <> 'ARCHIVED'""")
    op.execute("""CREATE UNIQUE INDEX meta_ig_account ON connections(provider_account_id)
        WHERE provider='meta' AND channel='instagram' AND status NOT IN ('ARCHIVED','DISCONNECTED')""")
    op.execute("ALTER TABLE conversations ADD COLUMN meta_last_inbound timestamptz")


def downgrade():
    op.execute("ALTER TABLE conversations DROP COLUMN meta_last_inbound")
    op.execute("DROP INDEX meta_ig_account")
    op.execute("DROP INDEX meta_ig_app")
    op.execute("DROP TABLE meta_ig_tokens")
    op.execute("DROP TABLE meta_ig_login")
