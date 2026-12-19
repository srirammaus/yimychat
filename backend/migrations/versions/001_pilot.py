from alembic import op

from migrations.pilot_schema import schema

revision = "001_pilot"
down_revision = None

TENANT_TABLES = ("applications", "connections", "flows", "flow_versions", "conversations",
                 "runs", "messages", "delivery_attempts", "business_actions", "action_calls", "jobs")


def upgrade():
    conn = op.get_bind()
    op.execute("CREATE ROLE yimy_tenant NOLOGIN")
    op.execute("GRANT yimy_tenant TO CURRENT_USER")
    schema.create_all(conn, checkfirst=False)
    for table in TENANT_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"""CREATE POLICY tenant_scope ON {table} TO yimy_tenant
                   USING (workspace_id = nullif(current_setting('yimy.workspace_id', true), '')::uuid)""")
        op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO yimy_tenant")


def downgrade():
    schema.drop_all(op.get_bind(), checkfirst=False)
    op.execute("DROP ROLE yimy_tenant")
