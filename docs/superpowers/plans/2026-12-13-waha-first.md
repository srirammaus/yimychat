# WAHA WhatsApp Pilot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let one laundry business publish a WhatsApp flow that books a pickup and checks its status through its existing business API.

**Architecture:** Keep the three service boundaries in the product spec. Serve the existing React frontend as static files, run Core as an HTTP API, and run the Python conversation engine inside a background worker. Core and the worker share one backend image, one repository and one PostgreSQL database for the pilot.

**Tech Stack:** React/Vite, Python/FastAPI, SQLAlchemy, Alembic, PostgreSQL, pytest and WAHA. Use Docker Compose for local integration. PostgreSQL also holds the durable work queue.

**Spec:** [Product and application plan](../../PRODUCT_AND_APPLICATION_PLAN.md) and [frontend journeys and editor requirements](../../BASE44_FRONTEND_PROMPT.md).

## Global Constraints

- Each business owns its WhatsApp identity. Scope application data by workspace and application; resolve both on the server.
- The business system owns bookings, availability and customer eligibility. A phone number alone does not authorize a status lookup.
- Preview uses sample data. Live runs use a published version. AI and a staffed inbox are optional.

## Review Focus

- A user guesses another tenant's connection ID → deny access (task 1).
- An inbound webhook arrives twice → enqueue once (task 2).
- A flow is republished while a customer is answering → resume the pinned version (task 3).
- A booking succeeds but the response is lost → recover the same booking reference (task 4).
- A connection loses a rich-message capability → deliver a numbered text menu with the same choice mappings (task 5).

---

## Business rollout

### Tenant identity and administration

Use the workspace as the tenant. Its immutable UUID (`workspaces.id`, exposed as `tenant_id` in API responses) is the tenant key. Existing design references to `workspace_id` mean a foreign key to this same UUID. On first customer signup, provision one tenant, one admin membership and one default application in one transaction. Key provisioning by the verified login identity (issuer, subject); concurrent callbacks or later logins must return the same tenant. Each new customer gets a different tenant ID. Future invited staff receive a membership in their employer's existing tenant and bypass new-customer provisioning.

All current customer accounts have the tenant admin role, with authority over their own apps, credentials, connections and automations. Reserve staff invitations and narrower permissions for a later release. KT's platform super admin is a separately provisioned identity: add `users.is_platform_admin boolean default false`, set only through trusted operator provisioning. Public signup and tenant admin APIs cannot grant this flag. Core checks authority on every request. Derive scope from the authenticated membership and requested resource, never from a client-supplied tenant ID alone.

Add `backend/core/platform_admin.py` for KT to list, create, update, disable and delete tenants, users and tenant resources across the platform. Require an explicit target tenant for tenant operations. Add `platform_audit(id, actor_user_id, target_tenant_id, resource_type, resource_id, operation, occurred_at, outcome)` in the control database. Preserve audit identifiers after deletion. Tenant deletion first disables access, stops jobs and disconnects sessions, then purges tenant-owned data and credentials through a resumable operation. User deletion revokes sessions and memberships; deleting a tenant's last admin requires an explicit ownership transfer or tenant deletion.

**Database growth path.** Start with one PostgreSQL database. Keep users, tenants, memberships, audit and storage routing in that database as the control plane. Add `workspaces.storage_route` with default `shared`. Implement `tenant_session(tenant_id)` in `backend/core/db.py` for tenant-owned queries and worker claims. Initially every route uses the same pool and every query still includes tenant scope. A future dedicated database uses the same operational schema and tenant UUID. Move an individual tenant by pausing intake/claims at a durable boundary, draining in-flight calls, copying its app data including jobs and dedupe keys, validating counts and references, switching its route, then resuming. Resolve control-plane identities by stable IDs across databases. Route workers and webhooks as well as HTTP reads before enabling the first dedicated database.

### One customer using two WhatsApp integrations

An admin can create two separate connections under the same tenant and application: `channel=whatsapp, provider=waha` and, in a later release, `channel=whatsapp, provider=meta`. Give each a distinct connection ID and setup screen. KT hosts WAHA and the admin pairs their business session. For Meta, the admin supplies their own authorized account identifiers and credentials through Core; keep only secret references in connection records. Verify onboarding and callback ownership before activation. Treat same-number migration or coexistence as a separate onboarding check.

Define a provider registry keyed by provider in `backend/providers/registry.py`. Each adapter supplies its configuration fields, verification, inbound normalization, outbound rendering and capabilities. Only WAHA is enabled for the pilot. Add Meta WhatsApp, Instagram and Messenger as independent adapters later. A flow targets one connection; its published version snapshots the connection ID. Route incoming events using the authenticated connection and run outgoing replies through that same connection. To reuse a flow on another provider, copy its draft, select the new connection and validate it before publishing.

The builder asks Core for the selected connection's supported step options, limits and fallbacks. For each option return `native`, `fallback` or `unavailable`, plus the reason. For example, a choice may render as buttons on a verified connection or numbered replies on another. Hide or disable unsupported media, templates or interaction types. Validate again on publish and send. If capability changes mid-run, use an approved fallback or surface a delivery failure. Business operations such as booking a pickup remain scoped to the application; the adapter controls how customers supply inputs and receive results.

**Acceptance additions to tasks 1, 2 and 5.** Verify repeated signup returns one tenant ID, two customers receive different IDs, tenant A cannot edit tenant B, and a KT super-admin operation records its actor and target. Use two fixture connections with different capability profiles in one tenant; switching connections must change the editor options, reject an incompatible publish, and keep inbound messages, replies and credentials bound to the correct connection. Exercise storage routing with a test override before migrating any tenant.

1. **Prove connectivity.** The implementer pairs one pilot number, confirms inbound and outbound text on a real device, checks reconnect behavior, and records the WAHA edition, engine and features actually observed. Recommend a YimyChat-operated WAHA instance for the pilot, with its session assigned to one workspace. Resolve hosting cost and permitted deployment terms before onboarding.
2. **Prove the customer journey.** The owner edits greetings and choices, previews the flow, then publishes it. The customer sends “Hi”, selects pickup, supplies address, service and preferred day, picks an available slot and receives a booking reference. A second customer can check a booking after the business API verifies the required details.
3. **Decide whether to expand.** Review completed pickups, failed actions, undelivered replies and cases requiring staff. Release to a second business after both journeys pass on a real phone, webhook replay produces one booking, and a failed delivery is visible to the owner. Pilot metrics establish a baseline before setting commercial targets.

## Channel configuration and feasibility

Treat the following as onboarding requirements to validate during each connector pilot. Store a provider plus a channel on each connection. Use the connection's verified capabilities to populate editor options, validate publishing and render outbound messages.

| Connector | Setup and proof before enabling | Customer-facing options |
|---|---|---|
| WhatsApp / WAHA — first | Operator configures trusted WAHA endpoint, server-side credential reference, tenant session, pairing and webhook verification. Test send and receive after reconnect. | Start with text and numbered replies. Enable buttons, lists or media individually after verifying the selected engine/session. |
| WhatsApp / Meta — pipeline | Separate business/phone identifiers, access credentials and callback subscription. Validate account eligibility and template approval. | Expose supported interactive messages and approved templates according to conversation context. |
| Web chat — pipeline | Register widget, allowed site origins and visitor session identity. | Offer text and web quick replies. Gate uploads on storage and access controls. |
| SMS — pipeline | Configure provider, sender, destination coverage, inbound callback and consent handling. | Offer text and numbered replies. Check message length and delivery reporting for the selected route. |
| Instagram / Messenger — pipeline | Separate connectors for the linked professional account or Page, permissions and event subscriptions. | Enable only replies, media and interactions verified for that connector and messaging window. |

Future connectors appear as planned in Channels. A workspace can publish only against a connected provider. Keep option IDs independent of labels and rendering format.

## File map and data ownership

Proposed new paths below are relative to the repository root. Keep the current frontend graph shape (`nodes`, `branches`, `config.options`) so existing drafts and preview logic have the same semantics.

| Files | Responsibility |
|---|---|
| `compose.yaml`, `backend/pyproject.toml`, `backend/core/api.py`, `backend/core/access.py` | Start API, worker, PostgreSQL and WAHA. Authenticate browser sessions and authorize workspace membership. |
| `backend/core/models.py`, `backend/migrations/versions/001_pilot.py` | Create relational schema, constraints and indexes. |
| `backend/core/connections.py`, `backend/providers/waha.py` | Connect/pair, check health, verify and normalize inbound events, send replies. Core owns provider credentials. |
| `backend/core/flows.py`, `backend/engine/runtime.py`, `backend/worker.py` | Save and publish graphs, resume runs, process due work and outbound delivery. |
| `backend/core/actions.py` | Execute configured business operations with tenant credentials and input/output mappings. |
| Existing `Frontend/src/lib/yimy/apiClient.js`, `store.jsx` (same directory), `Frontend/src/lib/AuthContext.jsx`, `Frontend/src/pages/Channels.jsx`, `Builder.jsx` (same directory) | Replace demo bootstrap and mutations on the live route, load capabilities, show connection and delivery failures. Preserve Test Lab simulation. |

**PostgreSQL.** Use workspaces, memberships and applications for access; connections for provider/session, health, secret reference and capability JSON; flows for mutable drafts and flow_versions for immutable published JSON. Conversations are unique by workspace, app, connection and provider contact ID. Persist version ID, current node, variables, ownership and revision on each run. Store messages and attempts with timestamps for delivery tracing. Business actions store operation names and mappings. Jobs store kind, payload reference, due time, attempts, lease expiry and status. Use compound tenant foreign keys and scope every repository query. Enforce uniqueness for inbound (connection, event ID), outbound logical reply ID and booking operation key. Store secrets outside graph JSON and logs.

## Component reference for the pilot

The frontend paths below exist today. Backend paths, schema, endpoint contracts and timings below are proposed implementation decisions. Deploy one static frontend, two Python processes from one image (API and worker), PostgreSQL and WAHA. The laundry business operates its own API.

### 1. React frontend — what the owner operates

All paths in this table start at `Frontend/src/`.

| File | Role and interaction |
|---|---|
| `lib/AuthContext.jsx` | Load the signed-in user and workspace memberships from Core. End the server session on logout. |
| `lib/yimy/apiClient.js` | Make authenticated HTTP requests. Return typed-by-convention results for save, publish, pairing and trace. Surface conflicts and permission errors to the caller. |
| `lib/yimy/store.jsx` | Hold the selected workspace/application and its loaded records. Invalidate scoped data when switching applications. |
| `pages/Channels.jsx` | Start pairing, display the short-lived QR supplied by Core, show connection health and verified features. |
| `pages/Builder.jsx` | Load the editable graph and draft revision. Save edits with the expected revision. On conflict, offer reload before overwriting another editor's work. Publish the saved revision. |
| `components/yimy/AutomationCanvas.jsx` | Draw and move cards and connections. Save positions as graph metadata. |
| `components/yimy/inspector/Inspector.jsx` | Edit selected step configuration. Use connection capabilities to show available output formats and fallbacks. |
| `pages/TestLab.jsx`, `lib/yimy/engine.js` | Run sample conversations locally. Share input/expected-output fixtures with the Python runtime so preview predicts live behavior. |
| `pages/Inbox.jsx` | Display scoped message history, pending sends, failures and unknown delivery outcomes. Agent assignment is a later release. |
| Proposed `pages/PlatformAdmin.jsx` and existing `App.jsx` | Register a KT-only administration route. Search tenants/users, select an explicit target, manage lifecycle and display audit outcomes. Core authorizes every operation. |

### 2. Core API — what the browser and WAHA call

| Proposed file | Owns |
|---|---|
| `backend/core/api.py` | FastAPI entry point, session/login routes, workspace bootstrap and route registration. Translate domain errors to HTTP statuses. |
| `backend/core/access.py` | Validate identity, look up active membership, check role and return the authorized workspace/application scope. |
| `backend/core/db.py` | SQLAlchemy engine, connection pool and transaction context used by API and worker. |
| `backend/core/models.py` | ORM mappings and tenant-scoped relationships from the schema below. |
| `backend/core/connections.py` | Pair sessions, record capability probes, accept verified webhooks, deduplicate and enqueue. |
| `backend/core/flows.py` | Save drafts, validate references and supported steps, publish immutable versions. |
| `backend/core/actions.py` | Resolve a configured business action, validate mapped inputs, perform the allowed HTTP call and normalize the result. Shared with the worker. |
| `backend/core/history.py` | Read paginated conversation messages and sanitized delivery attempts for the owner. |
| `backend/core/platform_admin.py` | Require platform authority; provision, suspend or delete users and tenants, manage explicitly targeted tenant resources and write platform audit events. |
| `backend/core/db.py` (routing) | Resolve workspace storage_route from the control database and open the operational transaction for that tenant. Default route is shared. |
| `backend/providers/registry.py` | Map provider key to adapter and setup schema. Expose enabled providers and connection-specific capabilities to the editor. |
| `backend/providers/waha.py` | Implement the first registered adapter: pair, verify session and events, normalize inbound messages, render and send replies. Future sibling modules are meta_whatsapp.py, instagram.py and messenger.py. |

| Endpoint | Success contract |
|---|---|
| GET /apps/{id}/workspace | Return authorized app, connections and flow summaries. |
| POST /apps/{id}/connections/{cid}/pair | Owner starts pairing and receives pairing state and expiring QR when available. |
| GET /apps/{id}/connections/{cid}/capabilities | Return connection status, verified features, fallback modes and last check time. |
| PUT /apps/{id}/flows/{fid}/draft | Accept graph and expected revision. Return new revision or 409 on stale edit. |
| POST /apps/{id}/flows/{fid}/publish | Accept saved revision. Return immutable version ID or validation errors naming the affected steps. |
| POST /webhooks/waha/{cid} | Authenticate provider request, bind it to its configured session, then acknowledge after durable commit. A duplicate receives a successful acknowledgment. |
| GET /apps/{id}/conversations/{cid}/messages | Return chronological messages with delivery state and a pagination cursor. |

### 3. PostgreSQL — what survives a restart

Use UUID primary keys named `id`, UTC `timestamptz` timestamps, text for external identifiers, integers for revisions and JSONB for structured payloads. Each table has `created_at`. In the table below **scoped** adds required `workspace_id` and `application_id`. Composite foreign keys enforce that referenced parents belong to the same scope.

| Table | Additional columns | Important rule |
|---|---|---|
| workspaces | name, status, storage_route, provisioned_for_user_id | Tenant root; id is the public tenant_id. Default route shared. Unique provisioned_for_user_id makes initial signup repeatable. |
| users | issuer, subject, display_name, status, is_platform_admin | Unique (issuer, subject) from identity provider; platform authority defaults false |
| platform_audit | actor_user_id, target_tenant_id, target_user_id, resource_type, resource_id, operation, occurred_at, outcome | Control-plane history, retained independently of deleted targets |
| memberships | workspace_id, user_id, role, active | Unique (workspace_id, user_id) |
| applications | workspace_id, name, timezone | Timezone is for display and business hours |
| connections (scoped) | channel, provider, endpoint_ref, session_name, provider_account_id, config_json, secret_ref, webhook_secret_ref, status, capabilities_json, checked_at | Unique WAHA session per endpoint. config_json holds provider-specific nonsecret settings. Capability entries record native/fallback/unavailable, limits and reason. |
| flows (scoped) | name, connection_id, draft_graph, draft_revision, published_version_id | Published pointer nullable until first publish |
| flow_versions (scoped) | flow_id, version_no, connection_id, graph, published_by, published_at | Unique (flow_id, version_no); freeze connection and graph together |
| conversations (scoped) | connection_id, provider_contact_id, owner_mode, next_sequence | Unique (connection_id, provider_contact_id) within scope |
| runs (scoped) | conversation_id, flow_version_id, node_id, variables_json, expected_choices_json, revision, status, waiting_until, ended_at | One active run per conversation in the pilot |
| messages (scoped) | conversation_id, run_id, direction, sequence, provider_event_id, connection_id, logical_reply_id, provider_message_id, payload_json, delivery_state | Unique inbound event per connection, outbound logical reply per scope, sequence per conversation |
| delivery_attempts (scoped) | message_id, attempt_no, started_at, finished_at, outcome, provider_reference, error_code | Unique (message_id, attempt_no); redact provider errors |
| business_actions (scoped) | action_key, endpoint_ref, method, credential_ref, input_map, output_map, supports_idempotency | Unique action_key per application |
| action_calls (scoped) | run_id, action_id, operation_id, input_json, result_json, status | Unique operation_id per scope; reuse across retries |
| jobs (scoped) | kind, conversation_id, payload_json, dedupe_key, due_at, status, attempts, lease_token, lease_until, last_error | Unique dedupe_key per scope; index (status, due_at) and lease_until |

**Routing before and after a tenant move.** Keep workspaces, users, memberships and platform_audit in the control database. Applications and their operational records move together. Include tenant_id and connection_id in the registered webhook path (`POST /webhooks/waha/{tenant_id}/{connection_id}` supersedes the shorter pilot URL above). Use tenant_id to locate storage, then authenticate the webhook for the exact connection and session before accepting it. Browser requests resolve the selected workspace through authenticated membership. Workers poll active storage routes and carry tenant scope on every job. This permits one connection per tenant today or several connections under the same tenant later.

Use one transaction to save each inbound message and its job. Use another to advance a run, record the outgoing message or action request, and enqueue the corresponding job. A crash then leaves either all of a turn's writes or none. Keep the permanent booking record in the laundry system. Store only required conversation fields and sanitized action results under the pilot's agreed retention period.

### 4. Python worker — what runs and when

| Proposed file | Responsibility |
|---|---|
| `backend/worker.py` | Continuous process. Claim due jobs, dispatch by kind, record completion or retry and recover expired leases. |
| `backend/engine/runtime.py` | Pure function `advance(graph, state, event)`. Resolve the current node and return updated state and effects. |
| `backend/engine/turns.py` | Lock a conversation, process pending inputs in stored sequence, load the pinned graph, invoke the runtime and commit effects. |
| `backend/providers/waha.py` | Called by delivery jobs to render and send the next logical reply. Also used by Core for pairing and inbound normalization. |

**Recommended starting timings.** Treat these as configurable pilot defaults. Store due times in UTC and translate local pickup appointments using the laundry application's timezone.

| Work | Trigger and timing | Failure behavior |
|---|---|---|
| Process inbound turn | Webhook writes a job due immediately. Worker checks on startup and after each job; sleep 1 second when idle. | Lock the conversation before processing. Duplicate inbound IDs produce no second turn. |
| Wait / no response | Set due_at from the step, e.g. entering a 30-minute wait at 10:00 creates a 10:30 job. | Include run revision and node ID. If the customer already replied or the run ended, consume the timer without sending. |
| Send or call business API | Dispatch immediately after the turn commits. Claim with a 60-second lease; bound each external request to 10 seconds. | Retry safe transient failures after 5, 30 and 120 seconds. After four total attempts surface a failure. An ambiguous send goes to review; retry an ambiguous booking only with confirmed provider idempotency. |
| Recover after restart | On every claim, include expired leases. Claim with FOR UPDATE SKIP LOCKED and commit before network I/O. | Require the lease token when completing a job. If an outbound attempt started and its result is unknown, apply the ambiguity rule above. |
| Refresh WAHA health | Schedule one check per connected session every 60 seconds; pairing screen can request an immediate refresh. | Record last successful check and disconnected state. Resume pending safe deliveries after reconnect, preserving conversation order. |

Example: Priya replies “2”. Core stores the message and its sequence. The worker reads the choice mapping saved **when Priya received the menu**, advances the pinned run and requests available slots. A delayed reply timer for the old menu sees the changed revision and exits.

### 5. WAHA — how the transport fits

The proposed operator-managed WAHA container runs inside YimyChat hosting. WhatsApp is the external network. In `compose.yaml`, give WAHA persistent session storage and restrict management access to the backend. Keep the deployed edition/engine configurable. In `backend/providers/waha.py`, implement pairing, session status, webhook verification/normalization and send using the selected deployment's documented interface.

Core binds each incoming connection ID to its expected session and provider authentication. Ignore self-sent echoes. The worker sends a logical message through the adapter and records the provider reference. Distinguish provider acceptance from delivery confirmation and update delivery state only when matching evidence arrives. Start with text and numbered choices. Record native button/list support per connection after a send-and-receive probe on the pilot device. A disconnected session appears in Channels with a reconnect action.

### 6. External laundry API — what the customer business supplies

The implementer maps these logical operations to the business's actual URLs and credentials in Core. The names below are the YimyChat contract; the laundry vendor chooses its own service files, database and routes.

| Operation | Request | Expected response and branch |
|---|---|---|
| get_pickup_slots | service, address or service area, preferred local date/time | Stable slot IDs, labels and timezone; empty result offers another date. |
| create_pickup | selected slot ID, service, pickup address, required contact fields and persisted operation ID | Booking reference and confirmed pickup time. An expired slot returns to selection. Repeat operation ID returns the original booking. |
| get_laundry_status | booking reference and verification fields required by the laundry business | Verified status and estimated return. Unknown references and failed verification receive the same customer-facing response. |

The laundry business supplies test credentials and fixtures for an available slot, expired slot, duplicate booking and failed verification. The owner can then edit customer-facing prompts in React while Core continues to enforce the configured operation and response mapping.

## Implementation sequence

Use a disposable PostgreSQL database for integration tests. For each task run its named test file from the root using `python -m pytest <file> -q`. Commit each green slice separately.

### 1. Workspace and authenticated application

**Files:** API, access, models, migration and Compose from the map. **Interface:** `require_app(user_id, app_id) -> AppScope` returns workspace and application IDs or denies access. Recommend an existing OIDC identity provider with a server-managed session.

- [ ] Add `backend/tests/test_access.py` with `test_foreign_connection`: tenant B reading tenant A's connection gets 404; the owner gets 200.
- [ ] Run the file; expect failure before routes exist.
- [ ] Apply the migration, implement session verification and scoped reads, and expose authenticated `GET /apps/{id}/workspace`.
- [ ] Run the file; expect pass. Commit “Scope workspace access”.

### 2. Receive one verified WhatsApp message

**Files:** connections, WAHA adapter and API. **Interface:** `normalize_inbound(payload, connection) -> InboundEvent | None` returns event ID, sender, text and verified scope. Ignore outbound echoes.

- [ ] Add `backend/tests/test_waha.py`: replay one verified fixture twice and assert one inbound job; wrong verification credentials produce zero jobs.
- [ ] Run the file; expect failure.
- [ ] Add pairing/health endpoints and `POST /webhooks/waha/{connection_id}`. Verify against the configured session and the deployed WAHA webhook authentication mechanism. Persist event and job atomically before acknowledging.
- [ ] Run the file; expect pass. Commit “Receive tenant WhatsApp events”.

### 3. Publish a flow and resume it after restart

**Files:** flows, runtime and worker. **Interfaces:** `publish(app_id, flow_id, draft_revision) -> version_id`; `advance(graph, state, event) -> (next_state, effects)`. Effects represent replies, due timers or named actions.

- [ ] Add `backend/tests/test_runtime.py`: start on v1, publish v2, restart the worker and answer a v1 prompt. Assert the v1 branch runs once. A stale no-response timer after that answer emits nothing.
- [ ] Run the file; expect failure.
- [ ] Add draft save and publish routes with revision checks. Implement keyword trigger, message, choices, input validation, condition, wait and end. Claim due jobs with PostgreSQL row locks and expiring leases. Serialize turns per conversation and commit state, message trace and outbox together. Dispatch sends separately; show ambiguous sends for review.
- [ ] Run the file; expect pass. Commit “Resume published conversation flows”.

### 4. Complete booking and verified status lookup

**Files:** actions, runtime and worker. **Interface:** `execute_action(scope, action_key, inputs, operation_id) -> ActionResult` yields success, business error or technical error.

- [ ] Add `backend/tests/test_laundry.py`: simulate lost booking response, retry with the same operation ID, assert one booking and the same reference. Incorrect verification must return no order details.
- [ ] Run the file; expect failure.
- [ ] Configure allowlisted business endpoints for `get_pickup_slots`, `create_pickup` and `get_laundry_status`. Map returned slots to choices. Persist the operation ID before calling the booking API and require its idempotency support for automatic retries. Route unavailable slots, verification failures and timeouts to their configured branches.
- [ ] Run the file; expect pass. Commit “Complete laundry self-service”.

### 5. Connect the editor and pilot the live journey

**Files:** frontend files in the map, connections, flows and WAHA adapter. **Interface:** `GET /apps/{id}/connections/{id}/capabilities` returns verified features and fallback modes; `render_choices(options, capabilities) -> OutboundMessage` selects the supported representation.

- [ ] Add `backend/tests/test_channel_options.py`: disable buttons/lists and assert two labeled numbered options, with reply “2” resolving to the second option's stable ID. Assert planned connectors cannot publish.
- [ ] Run the file; expect failure.
- [ ] Wire live workspace bootstrap, pairing status, draft saves, publish and delivery trace to Core. Keep preview isolated from live sends. Show fallback in the editor and use the same capability decision at publish and send. Limit live palette to implemented node types.
- [ ] Run the file and frontend production build; expect both to pass. Run the two business journeys on the pilot device, disconnect/reconnect and check the trace. Commit “Enable WAHA pilot workspace”.

## Later releases

After the pilot, write separate plans for approved organization knowledge via Filly, optional team inbox/handoff, then a second connector and consent-based campaigns. For knowledge, scope documents/chunks by workspace, app and audience, store files in object storage and enable pgvector when retrieval ships. For handoff, persist agent ownership, pause automated replies and provide a fallback when nobody is available. For each new connector, repeat setup, capability, fallback and real-device acceptance before offering it to customers.
