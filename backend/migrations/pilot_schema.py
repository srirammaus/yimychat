"""Frozen initial PostgreSQL schema for revision 001. Keep this snapshot immutable."""
from sqlalchemy import (Boolean, Column, DateTime, ForeignKey, ForeignKeyConstraint, Index,
                        Integer, MetaData, Table, Text, UniqueConstraint, Uuid, text)
from sqlalchemy.dialects.postgresql import JSONB

schema = MetaData()


def scoped_fk(columns, parent, targets):
    return ForeignKeyConstraint(["workspace_id", "application_id", *columns],
                                [f"{parent}.{key}" for key in ["workspace_id", "application_id", *targets]])

users = Table(
    "users", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("issuer", Text, nullable=False),
    Column("subject", Text, nullable=False),
    Column("display_name", Text, nullable=False),
    Column("status", Text, nullable=False, server_default="active"),
    Column("is_platform_admin", Boolean, nullable=False, server_default=text("false")),
    UniqueConstraint("issuer", "subject"),
)

workspaces = Table(
    "workspaces", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("name", Text, nullable=False),
    Column("status", Text, nullable=False, server_default="active"),
    Column("storage_route", Text, nullable=False, server_default="shared"),
    Column("provisioned_for_user_id", Uuid, ForeignKey("users.id"), nullable=False),
    UniqueConstraint("provisioned_for_user_id"),
)

memberships = Table(
    "memberships", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("workspace_id", Uuid, ForeignKey("workspaces.id"), nullable=False),
    Column("user_id", Uuid, ForeignKey("users.id"), nullable=False),
    Column("role", Text, nullable=False),
    Column("active", Boolean, nullable=False, server_default=text("true")),
    UniqueConstraint("workspace_id", "user_id"),
)

platform_audit = Table(
    "platform_audit", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("actor_user_id", Uuid, nullable=False),
    Column("target_tenant_id", Uuid, nullable=True),
    Column("target_user_id", Uuid, nullable=True),
    Column("resource_type", Text, nullable=False),
    Column("resource_id", Uuid, nullable=True),
    Column("operation", Text, nullable=False),
    Column("occurred_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("outcome", Text, nullable=False),
)

applications = Table(
    "applications", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("workspace_id", Uuid, nullable=False),
    Column("name", Text, nullable=False),
    Column("timezone", Text, nullable=False, server_default="UTC"),
    UniqueConstraint("workspace_id", "id"),
)

connections = Table(
    "connections", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("workspace_id", Uuid, nullable=False),
    Column("application_id", Uuid, nullable=False),
    Column("channel", Text, nullable=False),
    Column("provider", Text, nullable=False),
    Column("endpoint_ref", Text, nullable=True),
    Column("session_name", Text, nullable=True),
    Column("provider_account_id", Text, nullable=True),
    Column("config_json", JSONB, nullable=False),
    Column("secret_ref", Text, nullable=True),
    Column("webhook_secret_ref", Text, nullable=True),
    Column("status", Text, nullable=False),
    Column("capabilities_json", JSONB, nullable=False),
    Column("checked_at", DateTime(timezone=True), nullable=True),
    ForeignKeyConstraint(["workspace_id", "application_id"], ["applications.workspace_id", "applications.id"]),
    UniqueConstraint("endpoint_ref", "session_name"),
    UniqueConstraint("workspace_id", "application_id", "id"),
)

flows = Table(
    "flows", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("workspace_id", Uuid, nullable=False),
    Column("application_id", Uuid, nullable=False),
    Column("name", Text, nullable=False),
    Column("connection_id", Uuid, nullable=False),
    Column("draft_graph", JSONB, nullable=False),
    Column("draft_revision", Integer, nullable=False, server_default=text("0")),
    Column("published_version_id", Uuid, nullable=True),
    ForeignKeyConstraint(["workspace_id", "application_id"], ["applications.workspace_id", "applications.id"]),
    UniqueConstraint("workspace_id", "application_id", "id"),
    scoped_fk(["connection_id"], "connections", ["id"]),
)

flow_versions = Table(
    "flow_versions", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("workspace_id", Uuid, nullable=False),
    Column("application_id", Uuid, nullable=False),
    Column("flow_id", Uuid, nullable=False),
    Column("version_no", Integer, nullable=False),
    Column("connection_id", Uuid, nullable=False),
    Column("graph", JSONB, nullable=False),
    Column("published_by", Uuid, nullable=False),
    Column("published_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    ForeignKeyConstraint(["workspace_id", "application_id"], ["applications.workspace_id", "applications.id"]),
    UniqueConstraint("flow_id", "version_no"),
    UniqueConstraint("workspace_id", "application_id", "flow_id", "id"),
    UniqueConstraint("workspace_id", "application_id", "id"),
    scoped_fk(["flow_id"], "flows", ["id"]),
    scoped_fk(["connection_id"], "connections", ["id"]),
)

conversations = Table(
    "conversations", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("workspace_id", Uuid, nullable=False),
    Column("application_id", Uuid, nullable=False),
    Column("connection_id", Uuid, nullable=False),
    Column("provider_contact_id", Text, nullable=False),
    Column("owner_mode", Text, nullable=False),
    Column("next_sequence", Integer, nullable=False, server_default=text("1")),
    ForeignKeyConstraint(["workspace_id", "application_id"], ["applications.workspace_id", "applications.id"]),
    UniqueConstraint("connection_id", "provider_contact_id"),
    UniqueConstraint("workspace_id", "application_id", "id", "connection_id"),
    UniqueConstraint("workspace_id", "application_id", "id"),
    scoped_fk(["connection_id"], "connections", ["id"]),
)

runs = Table(
    "runs", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("workspace_id", Uuid, nullable=False),
    Column("application_id", Uuid, nullable=False),
    Column("conversation_id", Uuid, nullable=False),
    Column("flow_version_id", Uuid, nullable=False),
    Column("node_id", Text, nullable=False),
    Column("variables_json", JSONB, nullable=False),
    Column("expected_choices_json", JSONB, nullable=False),
    Column("revision", Integer, nullable=False, server_default=text("0")),
    Column("status", Text, nullable=False),
    Column("waiting_until", DateTime(timezone=True), nullable=True),
    Column("ended_at", DateTime(timezone=True), nullable=True),
    ForeignKeyConstraint(["workspace_id", "application_id"], ["applications.workspace_id", "applications.id"]),
    UniqueConstraint("workspace_id", "application_id", "conversation_id", "id"),
    UniqueConstraint("workspace_id", "application_id", "id"),
    scoped_fk(["conversation_id"], "conversations", ["id"]),
    scoped_fk(["flow_version_id"], "flow_versions", ["id"]),
)

messages = Table(
    "messages", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("workspace_id", Uuid, nullable=False),
    Column("application_id", Uuid, nullable=False),
    Column("conversation_id", Uuid, nullable=False),
    Column("run_id", Uuid, nullable=True),
    Column("direction", Text, nullable=False),
    Column("sequence", Integer, nullable=False),
    Column("provider_event_id", Text, nullable=True),
    Column("connection_id", Uuid, nullable=False),
    Column("logical_reply_id", Uuid, nullable=True),
    Column("provider_message_id", Text, nullable=True),
    Column("payload_json", JSONB, nullable=False),
    Column("delivery_state", Text, nullable=False),
    ForeignKeyConstraint(["workspace_id", "application_id"], ["applications.workspace_id", "applications.id"]),
    UniqueConstraint("connection_id", "provider_event_id"),
    UniqueConstraint("workspace_id", "application_id", "logical_reply_id"),
    UniqueConstraint("conversation_id", "sequence"),
    UniqueConstraint("workspace_id", "application_id", "id"),
    scoped_fk(["connection_id"], "connections", ["id"]),
    scoped_fk(["conversation_id", "connection_id"], "conversations", ["id", "connection_id"]),
    scoped_fk(["conversation_id", "run_id"], "runs", ["conversation_id", "id"]),
)

delivery_attempts = Table(
    "delivery_attempts", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("workspace_id", Uuid, nullable=False),
    Column("application_id", Uuid, nullable=False),
    Column("message_id", Uuid, nullable=False),
    Column("attempt_no", Integer, nullable=False),
    Column("started_at", DateTime(timezone=True), nullable=False),
    Column("finished_at", DateTime(timezone=True), nullable=True),
    Column("outcome", Text, nullable=True),
    Column("provider_reference", Text, nullable=True),
    Column("error_code", Text, nullable=True),
    ForeignKeyConstraint(["workspace_id", "application_id"], ["applications.workspace_id", "applications.id"]),
    UniqueConstraint("message_id", "attempt_no"),
    UniqueConstraint("workspace_id", "application_id", "id"),
    scoped_fk(["message_id"], "messages", ["id"]),
)

business_actions = Table(
    "business_actions", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("workspace_id", Uuid, nullable=False),
    Column("application_id", Uuid, nullable=False),
    Column("action_key", Text, nullable=False),
    Column("endpoint_ref", Text, nullable=False),
    Column("method", Text, nullable=False),
    Column("credential_ref", Text, nullable=True),
    Column("input_map", JSONB, nullable=False),
    Column("output_map", JSONB, nullable=False),
    Column("supports_idempotency", Boolean, nullable=False, server_default=text("false")),
    ForeignKeyConstraint(["workspace_id", "application_id"], ["applications.workspace_id", "applications.id"]),
    UniqueConstraint("application_id", "action_key"),
    UniqueConstraint("workspace_id", "application_id", "id"),
)

action_calls = Table(
    "action_calls", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("workspace_id", Uuid, nullable=False),
    Column("application_id", Uuid, nullable=False),
    Column("run_id", Uuid, nullable=False),
    Column("action_id", Uuid, nullable=False),
    Column("operation_id", Uuid, nullable=False),
    Column("input_json", JSONB, nullable=False),
    Column("result_json", JSONB, nullable=True),
    Column("status", Text, nullable=False),
    ForeignKeyConstraint(["workspace_id", "application_id"], ["applications.workspace_id", "applications.id"]),
    UniqueConstraint("workspace_id", "application_id", "operation_id"),
    UniqueConstraint("workspace_id", "application_id", "id"),
    scoped_fk(["action_id"], "business_actions", ["id"]),
    scoped_fk(["run_id"], "runs", ["id"]),
)

jobs = Table(
    "jobs", schema,
    Column("id", Uuid, primary_key=True, server_default=text("gen_random_uuid()")),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
    Column("workspace_id", Uuid, nullable=False),
    Column("application_id", Uuid, nullable=False),
    Column("kind", Text, nullable=False),
    Column("conversation_id", Uuid, nullable=True),
    Column("payload_json", JSONB, nullable=False),
    Column("dedupe_key", Text, nullable=False),
    Column("due_at", DateTime(timezone=True), nullable=False),
    Column("status", Text, nullable=False),
    Column("attempts", Integer, nullable=False, server_default=text("0")),
    Column("lease_token", Uuid, nullable=True),
    Column("lease_until", DateTime(timezone=True), nullable=True),
    Column("last_error", Text, nullable=True),
    ForeignKeyConstraint(["workspace_id", "application_id"], ["applications.workspace_id", "applications.id"]),
    UniqueConstraint("workspace_id", "application_id", "dedupe_key"),
    UniqueConstraint("workspace_id", "application_id", "id"),
    scoped_fk(["conversation_id"], "conversations", ["id"]),
)

flows.append_constraint(ForeignKeyConstraint(
    ["workspace_id", "application_id", "id", "published_version_id"],
    ["flow_versions.workspace_id", "flow_versions.application_id", "flow_versions.flow_id", "flow_versions.id"],
    name="fk_flows_published_version", use_alter=True))
Index("one_open_run", runs.c.conversation_id, unique=True, postgresql_where=runs.c.ended_at.is_(None))
Index("jobs_due", jobs.c.status, jobs.c.due_at)
Index("jobs_lease", jobs.c.lease_until)

