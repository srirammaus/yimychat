# YimyChat | Superadmin AI management and intent recognition

Planning only. First release covers one use case, matching a new customer enquiry to an existing published automation. NVIDIA Nemotron is the first provider. No customer-facing generated replies, tools, images, knowledge retrieval or autonomous actions in this release.

## 1. Decisions and user experience

Keep messaging connections (WhatsApp and Instagram) separate from AI connections (model endpoints). A connection is a named, versioned configuration. A feature selects exactly one connection or Off. This makes a platform-wide switch possible today while letting later features use different models without migrating existing flows.

Superadmin > Setup > AI Management at /platform/ai

    Feature                 Selected connection              Controls
    Intent recognition      AI_CHANNEL_1 / Nemotron          Change | Turn off

    AI connections                                            + Add connection
    AI_CHANNEL_1   NVIDIA / Nemotron       In use              Test | Edit
    AI_CHANNEL_2   OpenAI / GPT            Future example      Test | Use for intent

    Test intent recognition
    Select authorized test workspace and connection > Enter sample > Test
    Show keyword match, selected flow or no match, elapsed time and error category.

The second row illustrates future configuration. Do not create a placeholder GPT account. A test uses typed sample text and authorized flow descriptions only. It must never create a conversation, publish, run a flow or send a message.

### Add and switch

1. Add a connection. Assign a stable UUID and a unique display alias such as AI_CHANNEL_1. Select provider preset, model ID, approved base URL and server credential reference. Aliases are labels, never secrets or routing keys.
2. Offer the supplied NVIDIA preset with https://integrate.api.nvidia.com/v1 and nvidia/nemotron-3.5-super-vl-120b-a12b. The operator sets NVIDIA_API_KEY on the backend and workers. The page displays only credential availability. Never ask for the value in chat.
3. Save as inactive. Test with a synthetic classification under a short deadline. Check the returned schema as well as connectivity. Store test status, revision, timestamp and sanitized failure category. Test again after an endpoint, credential or model change.
4. Select Use for intent, review affected workspaces and destination provider, and confirm. Replace the single feature binding atomically with an expected revision check. Record who changed it, when and the previous and next versions. Never modify published workflow graphs to switch providers.
5. Editing an active record creates an inactive revision. Retain the last working revision for rollback. Block removal of an in-use revision. Off stops new AI classification immediately and preserves keyword and default routing. Never silently forward failed requests to another provider.

Initial scope is platform routing with workspace opt-in and per-trigger opt-in. No tenant can see credentials, register a provider or change the platform binding. Require a new workspace approval before sending data to a provider outside its approved set.

## 2. Provider communication

    WhatsApp / Instagram -> existing inbound jobs -> trigger router
      -> keyword rules first -> intent service only on a miss
      -> feature binding -> approved provider adapter -> validated candidate
      -> existing workflow engine -> normal channel delivery

Expose one internal operation, classify(text, candidates, deadline). Candidates carry short opaque IDs, intent descriptions and example phrases. Return a candidate ID or no_match. The model cannot select a tenant, channel, URL, SQL query, tool, message or arbitrary node.

| New backend module | Responsibility |
|---|---|
| backend/ai/registry.py | Approved presets, host allowlist, supported operations, credential references and adapter lookup. No arbitrary destinations from the browser. |
| backend/ai/chat_completions.py | Shared HTTPS transport for compatible endpoints using the existing httpx dependency. Disable redirects, bound time and response size, and normalize failures. |
| backend/ai/nvidia.py | NVIDIA preset and response parsing. Send a small text-only, non-streaming classification request. No tools or reasoning output. Verify model support with the connection test. |
| backend/ai/intent.py | Construct one classification request for eligible flows, validate the response against the candidate set, reject ambiguous results and record usage. |
| backend/ai/openai.py (future, only if needed) | Add provider-specific request or response handling for an OpenAI API model that cannot use the shared transport. |

A compatible new model on an approved endpoint usually needs only configuration and testing. A new provider needs a trusted host and credential preset. A different protocol needs an adapter and contract tests. Each vendor requires its own API credentials. Changing a model label alone cannot enable an unsupported API.

## 3. Message routing contract

1. Respect bot ownership, connection identity, channel access and existing run state. A customer answering a question, menu or delay stays in that run. Skip AI while waiting for a business action.
2. For an idle conversation, load published triggers for that workspace, application and exact messaging connection. Match explicit keywords across all candidates first, using existing priority and tie-breaking.
3. On a keyword miss, retain the best existing default branch for fallback. If the feature is off, no approved provider is ready, no eligible triggers exist or the budget is exhausted, use that fallback or stay silent.
4. Otherwise classify once across eligible triggers. Initially require an intent name, a short description, example phrases, a connected match branch and at least one manual keyword. On a recognized intent, follow the same match branch as a keyword. Avoid one API request per workflow.
5. Treat malformed, ambiguous, unknown or late results as no match. Use the original default branch or stay silent. Keep routing deterministic for existing flows. Never treat a model's self-reported confidence as a calibrated probability.
6. For each decision retain a unique inbound message ID, pinned connection revision, candidate flow version IDs, outcome category, duration and token usage when available. Do not record raw prompts, customer text, reasoning, keys or authorization headers in diagnostics.

Example: "pickup demo" matches the configured keyword locally. "Can someone collect my clothes tomorrow?" may select Pickup through AI. "Chennai" during a city question is a normal answer. An unrelated request follows the configured default or receives no response.

## 4. File-by-file delivery

### Phase A - Superadmin configuration and synthetic testing

- [ ] backend/migrations/versions/010_ai_management.py (new) and backend/core/models.py - Add platform AI connections, immutable revisions, per-feature binding and workspace approvals. Scope usage records to the tenant and application. Keep provider records outside the tenant database role. Reuse platform_audit with AI resource types.
- [ ] backend/core/platform_ai.py (new), backend/core/platform_admin.py and backend/core/api.py - Protect every /platform/ai endpoint with the existing kt dependency. Support list, create revision, test, activate, disable, rollback and workspace approval. Redact credentials on every response and reject stale writes.
- [ ] Frontend/src/components/yimy/AppShell.jsx and Frontend/src/App.jsx - Add the Superadmin-only sidebar link and guarded route beside Channel Management.
- [ ] Frontend/src/pages/platform/AIManagement.jsx (new) - Connection list, setup form, active feature, health, test console, switch confirmation, Off and change history. Use the existing authenticated API client.
- [ ] Add the NVIDIA adapter modules from section 2. Start with synthetic samples only. Gate release on staff-only access, successful classification tests and rollback with no customer traffic.

### Phase B - Intent recognition in the builder and workers

- [ ] Frontend/src/components/yimy/inspector/TriggerInspector.jsx, Frontend/src/pages/Builder.jsx and Frontend/src/lib/yimy/nodeCatalog.js - Replace the demo-only intent toggle and blanket blocker with capability-aware controls. Add description, examples, fallback preview and clear keyword priority text. Keep existing triggers off by default.
- [ ] backend/core/flows.py and backend/core/api.py - Replace the unconditional AI-intent rejection with server-side eligibility and field validation. Return only feature availability to customer workspaces. Leave keyword-only publication available during outages.
- [ ] worker/engine/runtime.py - Split keyword candidate selection from default selection. Keep this evaluator free of provider I/O.
- [ ] worker/engine/turns.py and worker/worker.py - Persist a pending decision against the inbound job. Preserve its position in conversation order while waiting. Release database locks before network calls. Recheck lease, owner, identity, binding revocation and flow eligibility before committing the decision. Consume each inbound event once. Discard obsolete results after takeover, opt-out or account changes.
- [ ] worker/intent.py (new) - Claim pending decisions with bounded concurrency and expiring leases. Use a short configurable deadline and no automatic retry after an uncertain response. Let the original channel worker fall back on deadline even if the intent worker is unavailable. The shared path covers worker/instagram.py and WAHA.
- [ ] worker/heartbeat.py, worker/monitor.py, backend/README.md and cmds - Document server-only configuration, startup, budget limits, per-workspace usage, health alerts, disable and recovery. Do not expose message contents in monitoring.

### Phase C - Acceptance and rollout

- [ ] backend/tests/test_platform_ai.py (new) - Deny non-admin access, reject unapproved hosts, test stale switches, redaction, revision pinning, disable and rollback.
- [ ] backend/tests/test_ai_intent.py (new) - Test both channels with mock providers. Verify zero requests for keywords, active runs and disabled workspaces. Verify one request on a miss, correct default precedence, cross-tenant isolation, timeout, invalid IDs, simultaneous replies, worker recovery and no duplicate sends.
- [ ] Frontend/tests/ai-management.cjs (new) - Test navigation, failed tests blocking activation, successful switch, Off and accessible trigger controls.
- [ ] Begin with AI off. Use synthetic labeled examples including confusing pairs and unrelated requests. Review wrong-route rates, no-match rates, latency and cost. Pilot in one authorized test workspace with explicit limits. Enable further accounts only after review.

## 5. Later extensions

Add feature bindings such as inbox_suggestions, knowledge_answers or lead_extraction only when their own permissions, prompts, output schemas and evaluations exist. They can reuse the connection registry. A provider switch for one feature must leave other features and open conversations unchanged.
