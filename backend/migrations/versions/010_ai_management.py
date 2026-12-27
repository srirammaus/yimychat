"""Platform-only AI connections and workspace-scoped intent decisions."""
from alembic import op

revision = "010_ai_management"
down_revision = "009_parallel_actions"


def upgrade():
    op.execute("""CREATE TABLE ai_connections (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), alias text NOT NULL UNIQUE,
        created_at timestamptz NOT NULL DEFAULT now())""")
    op.execute("""CREATE TABLE ai_versions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), connection_id uuid NOT NULL REFERENCES ai_connections,
        revision int NOT NULL, provider text NOT NULL, model text NOT NULL, credential text NOT NULL,
        timeout_seconds int NOT NULL CHECK(timeout_seconds BETWEEN 2 AND 30),
        tested_at timestamptz, test_status text, fingerprint text,
        UNIQUE(connection_id,revision))""")
    op.execute("""CREATE TABLE ai_bindings (feature text PRIMARY KEY, version_id uuid REFERENCES ai_versions,
        revision int NOT NULL DEFAULT 0)""")
    op.execute("INSERT INTO ai_bindings(feature) VALUES ('intent')")
    op.execute("""CREATE TABLE ai_approvals (
        workspace_id uuid REFERENCES workspaces ON DELETE CASCADE, provider text, enabled boolean NOT NULL,
        daily_limit int NOT NULL CHECK(daily_limit BETWEEN 1 AND 100000), revision int NOT NULL DEFAULT 1,
        PRIMARY KEY(workspace_id,provider))""")
    op.execute("""CREATE VIEW ai_intent_access WITH (security_barrier=true) AS
        SELECT a.workspace_id, a.daily_limit, a.revision AS approval_revision,
               b.version_id, b.revision AS binding_revision, v.timeout_seconds
        FROM ai_bindings b JOIN ai_versions v ON v.id=b.version_id
        JOIN ai_approvals a ON a.provider=v.provider
        WHERE b.feature='intent' AND a.enabled AND v.test_status='passed'
        AND a.workspace_id=nullif(current_setting('yimy.workspace_id',true),'')::uuid""")
    op.execute("GRANT SELECT ON ai_intent_access TO yimy_tenant")
    op.execute("""CREATE TABLE ai_decisions (
        message_id uuid PRIMARY KEY, workspace_id uuid NOT NULL, application_id uuid NOT NULL,
        job_id uuid NOT NULL UNIQUE, version_id uuid NOT NULL REFERENCES ai_versions,
        binding_revision int NOT NULL, approval_revision int NOT NULL, candidates jsonb NOT NULL,
        account text NOT NULL, status text NOT NULL, selected uuid, created_at timestamptz DEFAULT clock_timestamp(),
        deadline timestamptz NOT NULL, completed_at timestamptz, elapsed_ms int, tokens int,
        FOREIGN KEY(workspace_id,application_id,message_id) REFERENCES messages(workspace_id,application_id,id) ON DELETE CASCADE,
        FOREIGN KEY(workspace_id,application_id,job_id) REFERENCES jobs(workspace_id,application_id,id) ON DELETE CASCADE)""")
    op.execute("CREATE INDEX ai_queue ON ai_decisions(status,deadline)")
    op.execute("CREATE INDEX ai_usage ON ai_decisions(workspace_id,created_at)")
    op.execute("ALTER TABLE ai_decisions ENABLE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY ai_scope ON ai_decisions TO yimy_tenant
        USING(workspace_id=nullif(current_setting('yimy.workspace_id',true),'')::uuid)""")
    op.execute("GRANT SELECT, INSERT, UPDATE ON ai_decisions TO yimy_tenant")


def downgrade():
    for query in ("DROP TABLE ai_decisions", "DROP VIEW ai_intent_access", "DROP TABLE ai_approvals",
                  "DROP TABLE ai_bindings", "DROP TABLE ai_versions", "DROP TABLE ai_connections"):
        op.execute(query)
