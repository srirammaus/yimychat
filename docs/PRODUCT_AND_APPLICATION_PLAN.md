# YimyChat — business product and application plan

**Status:** planning baseline for discussion. This is a new product plan, not a change to Filly or Filly Backend. Competitor feature review was checked against Manychat Help Center materials on 14 November 2026; channel/provider details should be rechecked during implementation.

## 1. Product in one sentence

YimyChat lets a business connect a messaging channel, build customer journeys from visual steps, and optionally use its own business APIs, Filly-powered AI, or a staffed inbox inside those journeys.

## 2. Business problem and users

Many businesses need to answer repetitive questions and complete simple tasks in WhatsApp and other channels. Current options often force a choice between a developer-built integration and a technical automation product. YimyChat should give the owner a usable starting point while letting a developer configure a secure business-system connection once.

| User | Main job | What YimyChat should make easy |
|---|---|---|
| Business owner/operator | Set up and improve everyday conversations | Start with a template, edit prompts/options, preview, publish, see where customers get stuck |
| Technical implementer | Connect company systems and channels | Configure credentials, API operations, mappings, webhook and channel details; test safely |
| Support agent/team lead (optional) | Take over conversations that need a person | See open threads, assignment and history; reply from the inbox; resolve or return to automation |
| Business's end customer | Get an answer or complete a task | Use familiar messages/buttons, provide needed details, receive a clear result or route to help |

**Product principle:** the business should not need a paid human agent for self-service journeys such as booking laundry pickup or checking order status. Human support is an optional branch, not a dependency.

## 2A. Manychat feature review and what we should learn

Manychat's product is broader than a channel adapter or a chatbot. Its documented product areas include a visual Flow Builder and simpler Basic Builder; channel-specific triggers and default replies; keywords and intent recognition; message, data collection, condition and action steps; AI steps and AI-assisted flow creation; contacts, fields, tags and segments; sequences and broadcasts; an Inbox with assignment, reminders, notes and automation pause; integrations/HTTP requests; and analytics. Some functions depend on channel or plan. This is a feature reference, not a requirement that YimyChat clone all of it.

| Problem the business has | Manychat pattern in the documentation | YimyChat product answer |
|---|---|---|
| “I need to automate a question or event” | Triggers, keywords, default replies, channel-specific automation starts | Trigger library scoped to app + connected channel, with exact keyword/command matching first; optional intent trigger later |
| “I need a sequence of messages and branches” | Visual Flow Builder plus Basic Builder, message/data/condition/action blocks | Guided step editor first; optional canvas; publishable graph, response waits, no-response path and test trace |
| “I don't want to write the flow from scratch” | Templates and AI Flow Builder Assistant | Use-case templates; later add an assistant that drafts a reviewable flow, never auto-publishes it |
| “I need AI in one part of my journey” | AI Step can sit in an automation and has goal/context/tasks | Bounded optional AI node backed by Filly, application knowledge policy and explicitly allowed business tools |
| “I need to remember what this contact said” | Contact profiles, system/custom fields, tags and segments | Tenant-scoped contact/channel identities and configurable fields/tags; distinguish contact profile data from short-lived flow variables |
| “I want to call my business system” | Native integrations, HTTP external request actions, Zapier and app connectors | Named/versioned Business Actions with safe API setup, typed outputs and owner-friendly use in flows; later optional MCP tool connections |
| “A person needs to take over” | Inbox open/closed, assignment, notes/reminders, pause automation and manual replies | Optional inbox and handoff node; bot execution gate while human owns the thread; assignment and explicit resume/resolve policy |
| “I want to message many people” | Broadcasts/sequences and channel-specific message formats | Separate later Campaigns module with recipient eligibility, consent/opt-out, templates/approval, suppression and delivery audit |
| “Which automation works?” | Analytics/performance reporting | First measure automation starts/completions, branch drop-off, action errors and response time; avoid vanity metrics |

**Business opportunity:** compete through a simple setup path for real operational tasks, not through a promise of more channels. For example, a laundry owner can publish pickup/status self-service without staffing an inbox; a technical implementer connects the laundry API once, and the owner edits the flow afterwards. Make the integration effort and prerequisites visible instead of pretending any external app connects with no setup.

**Prioritized product scope:**

- **First release:** WAHA WhatsApp connection; one application/workspace model; triggers/keywords; messages, choices, collect-input, conditions, wait/no-response; deterministic HTTP business actions; PostgreSQL session persistence; test/publish; delivery and failure visibility.
- **Next:** Filly AI step and application-scoped knowledge; optional human inbox/handoff; contact fields/tags; assignment and pause/resume.
- **Later:** Meta WhatsApp Business onboarding via Meta authorization, templates/campaigns, more channels/providers, scheduled sequences, richer native integrations, visual analytics and AI-assisted flow drafts.

Manychat's docs describe its Flow Builder/Basic Builder, AI steps, inbox assignment and actions in its own product and plan/channel context; those details are not assumed to transfer to our provider connectors. References: [build an automation](https://help.manychat.com/en/articles/17741989-how-to-build-a-manychat-automation), [AI Step](https://help.manychat.com/en/articles/17742168-manychat-ai-step), [Inbox](https://help.manychat.com/en/articles/17742012-manychat-inbox), [contacts](https://help.manychat.com/en/articles/17741966-contacts-tab-overview), [actions](https://help.manychat.com/en/articles/17741873-actions), [broadcasts](https://help.manychat.com/en/articles/17742058-broadcasting-in-manychat-connecting-with-your-audience-at-scale).

## 3. Product model: one journey builder

Do not divide the product into separate “static chatbot” and “AI chatbot” products. The business builds an **Automation**: a trigger followed by steps and branches. Steps can be deterministic, call a business API, ask Filly AI, or hand off to a person. An automation can use only deterministic steps and still be useful.

```text
Trigger → Message / Question → Choice or Condition → Business Action
                                      ├→ Another message / action
                                      ├→ Optional AI step
                                      ├→ Optional human handoff
                                      └→ End / resolve
```

### Step types for the first useful product

1. **Trigger:** incoming message, keyword/command, selected reply, or application webhook event.
2. **Send message:** text and optional media/interactive content supported by the selected connection.
3. **Ask and collect:** text, number, email, date or other supported input; validate, save a flow variable, retry or take a timeout branch.
4. **Choice / condition:** explicit options, exact keyword rules, contact/session conditions and a default branch.
5. **Wait / delay:** pause until a customer response or a configured timeout.
6. **Business action:** run a named, preconfigured API operation; branch on success, business rejection or technical failure.
7. **AI step (optional):** answer using configured Filly/RAG knowledge and approved tools, or return a structured decision to the next step.
8. **Human handoff (optional):** mark open, assign to an agent/team/queue, pause automated replies and follow an explicit resolution policy.
9. **End / resolve:** stop the run and update the conversation state.

AI is a bounded step inside the journey, not a competing bot. Human takeover pauses the bot so the customer does not receive conflicting replies. For an automation-only customer, no inbox or agent staffing is required.

## 4. Channel and connection are different things

The screenshots show a builder choosing WhatsApp, Messenger, Instagram, Telegram, SMS and Email message steps. In our model:

- **Channel** means where the customer communicates: WhatsApp, web chat, SMS, etc.
- **Provider connection** means the account/transport that receives and sends that channel: WhatsApp via a tenant's WAHA session, WhatsApp via Meta Business API, SMS via a provider such as Twilio.
- **Trigger** is tied to an application and a connected channel endpoint. The inbound webhook resolves that connection before starting the automation.
- **Message/input steps** are rendered through the selected channel connection. Each adapter advertises verified capabilities. The builder either validates the selected interaction or requires an explicit fallback.

For initial scope, prioritize WhatsApp via WAHA because that is the stated first integration. Keep Meta WhatsApp as a distinct connector/onboarding path. A tenant must connect and own its account/session; a single shared logged-in WAHA identity is not shared across customers. Never imply that WAHA supports every Meta feature. Add Instagram, Messenger, SMS and other transports as future adapters after the common message/event contracts work.

A thread belongs to one channel connection. Cross-channel identity linking (same person on WhatsApp and web, for example) is a separate explicit feature with tenant-scoped identity rules. Do not silently merge contacts based only on a display name.

### Channel-aware response handling

The engine emits a provider-neutral message intent such as text, media reference, choice list, location request, or form-like interaction. The adapter maps it into the selected provider's payload and reports delivery/unsupported errors. If a feature is unsupported, a configured fallback may turn a choice list into numbered text. Do not treat all platforms as having equivalent buttons, media, forms, templates or policy rules. The same internal action/choice ID must be retained when translating button replies or text fallbacks.

The supplied screenshot's template composer types (text, image, document, contact, poll, buttons, list, location, video, audio, mixed buttons and carousel) are useful product references. They are not a promise that every channel/provider supports all of them. Provider approvals/templates and proactive bulk campaigns are separate capabilities from inbound automation and should follow after the basic conversation path is reliable.

## 5. External business applications and actions

YimyChat does not own a customer's operational records. A laundry application owns its bookings, pickup slots, customer verification and laundry status. YimyChat owns the automation configuration, session state, message history needed for the product, and an encrypted reference to the connection credentials needed to call that business system.

### Example: laundry self-service, no agent needed

```text
Customer: “Book a pickup” on WhatsApp
  → WAHA/Meta adapter sends normalized inbound event to Core API
  → Core API resolves workspace, app, channel connection and customer identity
  → Conversation engine resumes/creates the PostgreSQL session and starts the published trigger
  → Flow asks for address, service and preferred time; validates and stores answers
  → Named business action get_pickup_slots queries the laundry app
  → Flow shows available slots and waits for a selection
  → Named action create_pickup submits validated values with an idempotency key
  → Engine replies with booking reference and next steps from the typed result

Customer later: “Track my laundry”
  → Trigger asks for booking reference and any required verification
  → Named action get_laundry_status queries the laundry app
  → Flow maps approved fields (status, estimated return time) to a friendly reply
```

If an API fails, the flow should explain the problem and offer a safe retry or alternate next step. It must not invent an availability slot, booking or status. The customer's backend must enforce whether that customer can access that record; knowing a booking ID alone is not authorization.

### Make integration usable for both business and technical users

- Owner chooses a prebuilt use-case template and named operation blocks such as “Find pickup times” and “Create pickup.” They edit labels/prompts and map the friendly result fields.
- A technical implementer configures the connection once: approved host/base URL, method/path, authentication secret, request schema, response schema, timeouts and test cases.
- The flow references the named, versioned operation; it does not accept an arbitrary URL from a message or prompt.
- Keep secrets in backend storage, masked in UI and out of logs/model prompts. Return only allowlisted response fields to the engine.
- Provide an Advanced setup for custom REST APIs and a guided path/templates for common systems. Do not pretend that a nontechnical user can connect an undocumented API without someone supplying its contract and credentials.

## 6. What YimyChat owns and what stays external

| Concern | Owner |
|---|---|
| Workspace/users/roles, applications and published automation configuration | YimyChat Core API |
| WhatsApp account/session, provider credential and delivery | Business-owned provider connection managed by YimyChat adapter; tenant-scoped |
| Customer booking/order/catalog/source-of-truth data | External business application |
| API credential and safe operation mapping | YimyChat stores encrypted configuration; business API enforces authorization |
| AI model credentials and Filly RAG execution | YimyChat/Filly backend, server-side |
| Organization documents used for AI answers | YimyChat knowledge feature, scoped to workspace/application and AI step |
| Conversation session, flow variables, message/event trace, handoff state | YimyChat PostgreSQL, tenant-isolated |
| Human agent staffing and inbox | Optional YimyChat feature; can be omitted for self-service deployments |

## 7. Service boundaries

Keep the intended three product services, plus infrastructure components. They can start in one repository/deployment and split operationally only when justified.

### Service A — Core API (Python)

Owns authentication/authorization, SaaS tenancy, workspaces, application registration, service credentials, configuration, flow draft/publish APIs, provider connections, webhook verification/normalization, delivery adapters/outbox, named HTTP action registry and guarded execution, MCP access policy/proxy where needed, team/inbox endpoints, audit and usage limits.

### Service B — Chatbot Engine (Python)

Owns conversation/session orchestration, trigger selection (from published config), flow graph execution, variable collection/validation, turn ordering, deterministic message generation, optional Filly RAG/AI step invocation, and canonical response intent. It calls Core's restricted internal action interface when a business API or permitted integration tool is needed. It does not own provider credentials or send messages directly.

### Service C — Frontend

Responsive SaaS console for setup, automation building/testing/publishing, connections, knowledge, usage, and (optionally) live inbox/team management. It calls Core APIs only; no direct database access or browser-held provider/API secrets.

### Infrastructure / external dependencies

PostgreSQL (including pgvector where RAG needs vectors), object storage for documents/media, optional durable queue/worker, WAHA deployment, model provider, customer business APIs and future channel providers. These are not additional customer-facing services.

## 8. Tenancy, applications and provisioning

SaaS account model:

```text
YimyChat platform
└── Workspace (customer organization / tenant)
    ├── Members and roles
    ├── Application(s) registered by that workspace
    │   ├── Published automation versions
    │   ├── Channel/provider connections
    │   ├── Business action connections
    │   ├── Optional AI profile and authorized knowledge collections
    │   └── Sessions, messages and flow runs
    └── Plan/usage controls and audit
```

Create tenant/workspace and application via Core APIs; provision required rows/configuration transactionally. Store an `application_id` and `workspace_id` on all applicable records; validate ownership on every request. Start with shared PostgreSQL schemas and strict tenant scoping/RLS or repository enforcement, then consider database isolation tiers if product/compliance needs require it. Do not create one database for static conversations and another for AI. The external business's customer/order records remain in its own DB.

Filly has a separate existing data layout and codebase. Keep it unchanged. Reuse/port its RAG behavior behind a defined internal interface after the base conversation contracts are known; do not assume the new product's database is the same as Filly's database.

## 9. Session and conversation lifecycle

Use a durable PostgreSQL session/conversation identifier. Resolve a stable contact identity using workspace + application + channel connection + provider contact ID. A session may span multiple messages; a flow run pins the immutable published version that started it. Persist collected fields, active node, owner (bot/human), status, last activity, expiry, and version counter. Store inbound provider event IDs for deduplication and maintain ordering per conversation.

```text
Provider webhook → verify & deduplicate → resolve tenant/app/channel/contact
  → persist inbound event → enqueue/dispatch to Engine
  → load or create conversation/session + pinned flow run
  → execute until waiting/end/handoff → persist state + outbound outbox intent
  → provider adapter sends → delivery callback updates message status
```

If the customer chooses a button, map provider payload ID to the stable choice ID. If SMS/plain text fallback returns a number or label, resolve against the choices actually shown in that prompt. Old/unknown selections get a helpful re-prompt. A human-owned conversation suppresses bot execution until configured resume/close behavior.

## 10. First-pass data model

Use migrations and an ORM (suggest SQLAlchemy + Alembic) for managed schema evolution; keep schema changes reviewed and deployable. **Do not create a “vector database” as the tenant's whole database.** A vector store is an index/access method for embeddings, not a suitable replacement for relational records, transactions, constraints, session state or integration secrets. Use PostgreSQL as the tenant's application database and enable the `pgvector` extension for RAG embeddings in that same Postgres service (or a dedicated vector service only if scale later justifies it).

Tenant isolation is a separate design choice from vector search. Start with a shared PostgreSQL cluster and tenant-scoped schemas/rows using `workspace_id`/`application_id`, strict authorization and preferably row-level security where compatible. If compliance or scale later requires it, provision a dedicated PostgreSQL database/cluster per tenant; that database can still enable pgvector. Avoid one vector database per tenant as the default because ordinary application entities do not become vectors and this would duplicate/complicate transactional storage.

Store conversations/messages/session state and document mapping metadata in relational tables. Store embeddings alongside chunks with the same tenant/workspace/application/source identifiers and access policy. Retrieval filters must enforce those identifiers before similarity ranking. Optionally embed selected conversation summaries for AI memory only when explicitly needed; do not vectorize every message by default. Thus both RAG and conversations can live in the tenant's PostgreSQL database, but only document chunks (and any deliberately embedded memory) need vector columns/indexes. Confirm exact schema placement after the Filly audit and deployment requirements.

### Design now so a tenant can be moved later

Future per-tenant database isolation is feasible only if tenant ownership is explicit and consistent from the first schema migration. It is not automatic: a later move requires a tested export/copy, relationship validation, cutover, rollback and connection-routing procedure. Apply these rules to every new table:

1. Every tenant-owned row carries `workspace_id`; add `application_id` where configuration or runtime data is application-specific. Do not infer ownership by joining through an optional or ambiguous parent.
2. Tenant-owned foreign keys and uniqueness constraints must prevent cross-workspace links. Where supported, use composite keys/constraints such as `(workspace_id, conversation_id)` so a message cannot point to another workspace's conversation and a vector chunk cannot point to another workspace's source.
3. Include tenant scope in indexes and common lookup paths. Enforce workspace authorization in Core APIs and use PostgreSQL row-level security as defense in depth where the chosen connection/pooling model supports it.
4. Store document/source mappings, chunks and embeddings with the same ownership and permission metadata. The pgvector query must apply tenant, application, collection and audience filters before returning results.
5. Keep platform/control-plane records separate in ownership: global user identity, billing plan/catalog, and platform operations may remain shared. Workspace memberships and tenant configuration/data must have explicit workspace ownership. Maintain a control-plane tenant routing record that can map a workspace to its current database/cluster without exposing connection secrets to the client.
6. Avoid cross-tenant foreign keys and runtime joins. For data that must cross the boundary, use stable IDs and explicit Core API/service contracts rather than relying on a SQL join between tenant databases.
7. Treat migrations as versioned, repeatable operations. Define a tenant export/import manifest, row counts/checksums, vector reindex procedure, file/object-storage references, idempotent copy, write-freeze or dual-write cutover plan, validation, and rollback before moving a production tenant.

Example ownership shape:

```text
conversations:      id | workspace_id | application_id | ...
messages:           id | workspace_id | conversation_id | ...
knowledge_sources:  id | workspace_id | application_id | ...
document_chunks:    id | workspace_id | application_id | source_id | embedding
```

If Workspace 101 is moved to its own PostgreSQL database later, its conversation, message, source, chunk and related tenant-owned rows move together; the chunks are reindexed or copied with pgvector enabled. The shared control plane updates the Workspace 101 database route. Global login identity or plan catalog records do not move merely because that tenant's operational data moves. This makes isolation a planned deployment option, while keeping the initial SaaS deployment simpler.

### Platform/control-plane records

`workspaces`, `users`, `workspace_memberships`, `roles/permissions`, `applications`, `application_credentials`, `plans/usage_counters`, platform audit records, tenant database/provisioning metadata (only if separate DB provisioning is selected later).

### Tenant/application configuration records

`application_settings`, `channel_connections`, `provider_secret_refs`, `business_connections`, `http_actions`, `http_action_versions`, `mcp_connections` (only when connected MCP tools are intentionally supported), `mcp_tool_permissions`, `ai_profiles`, `knowledge_collections`, `knowledge_sources`, `flow_definitions`, `flow_versions`, `application_releases`.

Store each published flow version as validated immutable graph JSON (nodes, edges, trigger, node config, channel variants). Normalize triggers into a table only if query, ownership and event routing needs justify it; never edit a published version in place.

### Conversation/runtime records

`contacts`, `contact_identities`, `conversations`, `sessions` (or one canonical conversation/session table if the product does not need both), `inbound_events`, `messages`, `flow_runs`, `flow_run_variables` (or protected JSONB), `action_executions`, `handoffs`, `agent_teams`, `agent_memberships`, `outbound_outbox`, `delivery_events`, `pending_confirmations`, and operational audit events.

### RAG records

Reuse/adapt Filly's collection/source/chunk/vector pattern after schema audit. Every document, chunk and vector lookup must be scoped to authorized workspace/application/collection and user-facing vs staff-only policy. A live order or booking status comes from a named business action, not an old vector chunk. A direct/greeting LLM path must not bypass a configured “must retrieve organization data” policy. Organization-specific data is a first-class use case.

## 11. Authentication and integration safety

- Browser users authenticate to Core with workspace roles and app scoping.
- External applications can call a documented server-to-server API with an app credential, scoped and rotatable; avoid secrets in client-side web/mobile apps. Webhooks use signed verification and replay protection.
- Customer contact identity and YimyChat tenant identity are separate. Never treat an inbound phone/handle as permission to read a business record.
- Business APIs authenticate through per-connection credentials and allowlisted hosts/operations; validate payloads and response schemas, apply timeouts/rate limits, redact sensitive data, and support idempotency for writes.
- MCP connections are optional integration connections under explicit app/workspace ownership and per-tool allowlists. Existing Filly-managed built-in MCP servers are not automatically exposed as customer-configurable action servers. Avoid duplicating Filly MCP lifecycle until integration boundaries are designed.
- Provider/webhook secrets and AI keys stay server-side with rotation and audit.

## 12. UI/UX product direction

Use a Manychat-inspired visual automation canvas as an affordance, not as the only way to work. Default to a guided step editor; offer a visual graph for desktop, and an accessible sequential editor on mobile. Business owners should see understandable labels and templates; technical API configuration belongs in an advanced setup path. Provide preview/test before publish, clear validation errors, draft/published versions, and a readable “what happens when a customer replies?” trace.

Core areas: workspace/application switcher, Home, Automations, Inbox (only if enabled), Contacts/Conversations, Channels & Connections, Knowledge, Business Actions, Team & Settings. Bulk Campaigns/templates are later scope with their own consent and provider approval checks.

## 13. Delivery plan and decision gates

### Phase 0 — product and contracts

Agree on core user journeys, channel event/message contracts, session identity, app API authentication, graph schema and ownership boundaries. Audit Filly RAG and Filly Backend read-only. Do not refactor Filly as a prerequisite.

### Phase 1 — deterministic WhatsApp self-service

Create a workspace/application, connect one tenant-owned WAHA session, configure one incoming trigger, build/publish a simple menu and collect input, persist sessions in PostgreSQL, send text/buttons with fallback, and test webhook dedupe/retries. This is the smallest customer-visible useful slice.

### Phase 2 — business API action

Add guarded named HTTP actions and a laundry/order example. Demonstrate get slots/status and create booking safely with idempotency, field mapping, failure paths and customer authorization delegated to business API.

### Phase 3 — AI step + organization knowledge

Integrate Filly behind an interface, scope sources per app, allow an AI node alongside deterministic flow nodes, and implement safe “no evidence” behavior. Treat MCP tools as explicitly permitted actions, not a mandatory dependency.

### Phase 4 — human inbox and handoff (optional per workspace)

Add teams/agents, assignment, open/pause/resume/resolve states and agent replies through the same channel adapter. Validate that automation is suppressed during human ownership.

### Phase 5 — second channel/provider and campaigns

Add Meta WhatsApp as a second connection option; then select another channel/provider (for example SMS) to prove adapter portability. Add templates/campaigns only after channel eligibility, consent, suppression, approvals and delivery tracking are planned.

### Decisions to confirm during detailed design

1. WAHA hosting model and whether tenants provide a URL/session or connect to a centrally operated isolated WAHA deployment.
2. Shared PostgreSQL tenant schema/RLS versus database-per-tenant tiers.
3. Whether `conversation` and `session` should be one entity or linked entities in the runtime model.
4. External developer integration contract: webhook-only, synchronous turn API, or both. Recommended: webhook for messaging plus a synchronous API for apps that already own delivery.
5. Whether operator inbox is launch MVP or a later opt-in module. Do not require it for self-service customers.
6. First business API onboarding path and credential/auth methods to support.

## 14. Key risks and mitigations

| Risk | Plan |
|---|---|
| “Plug and play” gets confused with zero integration work | Ship useful templates; make API setup a one-time technical setup; keep daily flow editing owner-friendly |
| Every channel has different message limits | Capability-aware adapters and validation/fallbacks; don't promise universal rich messages |
| Tenant sessions/accounts leak across workspaces | Per-connection ownership, authorization checks, secret isolation and tenant-isolation tests |
| Repeated webhooks create duplicate bookings | Event dedupe, per-session ordering, action idempotency keys and durable outbox |
| AI invents live status or ignores business policy | Require named actions for live data; enforce retrieval policy and typed output/fallback |
| Bot speaks while agent owns conversation | Explicit ownership state and hard execution gate in engine |
| Complex graph is unusable for owners | Templates, list editor, clear preview and advanced canvas as optional view |
| Early scope becomes platform sprawl | Build one WAHA self-service flow before broad channel, campaign or MCP expansion |

## 15. Reference screenshots: product behaviors to carry forward

Use the user-supplied Manychat screenshots as behavior references: incoming-message keyword triggers, branching choices, message content blocks, collect-email/text waits with no-response paths, AI step available in a flow, actions including “mark open” and “assign conversation,” and channel/provider-specific content selection. The images are references, not instructions that override product/security requirements or a promise of exact Manychat feature parity.
