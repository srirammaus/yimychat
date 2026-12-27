"""Runtime schema. Keep the initial migration metadata immutable."""
from sqlalchemy import Boolean, Column, MetaData
from sqlalchemy.dialects.postgresql import JSONB
from migrations.pilot_schema import schema as initial

schema = MetaData()
for table in initial.tables.values():
    table.to_metadata(schema)

users = schema.tables["users"]
workspaces = schema.tables["workspaces"]
memberships = schema.tables["memberships"]
platform_audit = schema.tables["platform_audit"]
applications = schema.tables["applications"]
connections = schema.tables["connections"]
flows = schema.tables["flows"]
flow_versions = schema.tables["flow_versions"]
flow_versions.append_column(Column("capability_snapshot", JSONB))
conversations = schema.tables["conversations"]
runs = schema.tables["runs"]
messages = schema.tables["messages"]
delivery_attempts = schema.tables["delivery_attempts"]
business_actions = schema.tables["business_actions"]
business_actions.append_column(Column("enabled", Boolean, nullable=False, server_default="true"))
action_calls = schema.tables["action_calls"]
jobs = schema.tables["jobs"]

from sqlalchemy import DateTime, Text, Table, Uuid
for field in ("display_phone", "detected_account_id", "identity_status"):
    connections.append_column(Column(field, Text))
for field in ("verified_at", "disconnected_at"):
    connections.append_column(Column(field, DateTime(timezone=True)))

events = Table("connection_events", schema,
    Column("id", Uuid, primary_key=True), Column("workspace_id", Uuid),
    Column("connection_id", Uuid), Column("actor_id", Uuid), Column("status", Text),
    Column("created_at", DateTime(timezone=True)), Column("emailed_at", DateTime(timezone=True)))

from sqlalchemy import Integer
heartbeat = Table("worker_health", schema, Column("id", Integer, primary_key=True),
                  Column("last_seen", DateTime(timezone=True)))

from sqlalchemy import LargeBinary
instagram_sessions = Table("instagram_sessions", schema,
    Column("connection_id", Uuid, primary_key=True), Column("workspace_id", Uuid),
    Column("application_id", Uuid), Column("ciphertext", LargeBinary),
    Column("connected_at", DateTime(timezone=True)), Column("last_sync_at", DateTime(timezone=True)))

from sqlalchemy import Boolean
channel_defaults = Table("channel_defaults", schema, Column("key", Text, primary_key=True),
                         Column("enabled", Boolean, nullable=False))
channel_overrides = Table("channel_overrides", schema, Column("workspace_id", Uuid, primary_key=True),
                          Column("key", Text, primary_key=True), Column("enabled", Boolean, nullable=False))

action_groups = Table("action_groups", schema,
    Column("id", Uuid, primary_key=True), Column("workspace_id", Uuid), Column("application_id", Uuid),
    Column("run_id", Uuid), Column("revision", Integer), Column("node_id", Text), Column("wait_node", Text),
    Column("account", Text), Column("expected", Integer), Column("created_at", DateTime(timezone=True)),
    Column("deadline", DateTime(timezone=True)), Column("outcome", Text),
    Column("finished_at", DateTime(timezone=True)), Column("resumed_at", DateTime(timezone=True)))
for field, kind in dict(group_id=Uuid, lane=Integer, result_key=Text, definition=JSONB,
        due_at=DateTime(timezone=True), lease_token=Uuid, lease_until=DateTime(timezone=True),
        attempts=Integer, finished_at=DateTime(timezone=True), error_code=Text).items():
    action_calls.append_column(Column(field, kind))
messages.append_column(Column("during_action", Boolean))
