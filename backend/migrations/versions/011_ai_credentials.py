"""Encrypted provider keys and endpoint-specific approval scopes."""
from alembic import op

revision = "011_ai_credentials"
down_revision = "010_ai_management"


def access(scope):
    op.execute(f"""CREATE OR REPLACE VIEW ai_intent_access WITH (security_barrier=true) AS
        SELECT a.workspace_id, a.daily_limit, a.revision AS approval_revision,
               b.version_id, b.revision AS binding_revision, v.timeout_seconds
        FROM ai_bindings b JOIN ai_versions v ON v.id=b.version_id
        JOIN ai_approvals a ON a.provider=v.{scope}
        WHERE b.feature='intent' AND a.enabled AND v.test_status='passed'
        AND a.workspace_id=nullif(current_setting('yimy.workspace_id',true),'')::uuid""")


def upgrade():
    op.execute("""ALTER TABLE ai_versions ADD COLUMN base_url text,
        ADD COLUMN encrypted_key text, ALTER COLUMN credential DROP NOT NULL""")
    op.execute("""UPDATE ai_versions SET base_url=CASE provider WHEN 'nvidia'
        THEN 'https://integrate.api.nvidia.com/v1' ELSE 'https://api.openai.com/v1' END""")
    op.execute("""ALTER TABLE ai_versions ALTER COLUMN base_url SET NOT NULL,
        ADD CONSTRAINT ai_key_source CHECK ((credential IS NULL) <> (encrypted_key IS NULL)),
        ADD COLUMN approval_scope text GENERATED ALWAYS AS
        (CASE WHEN provider='compatible' THEN base_url ELSE provider END) STORED""")
    access("approval_scope")


def downgrade():
    # Never silently discard encrypted credentials or redirect custom connections.
    op.execute("""DO $$ BEGIN IF EXISTS (SELECT FROM ai_versions WHERE encrypted_key IS NOT NULL
        OR provider='compatible') THEN RAISE EXCEPTION 'Migrate stored AI keys before downgrade';
        END IF; END $$""")
    access("provider")
    op.execute("""ALTER TABLE ai_versions DROP COLUMN approval_scope,
        DROP COLUMN encrypted_key, DROP COLUMN base_url, ALTER COLUMN credential SET NOT NULL""")
