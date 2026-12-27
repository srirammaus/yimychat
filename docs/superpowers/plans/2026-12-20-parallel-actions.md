# YimyChat implementation plan for background and parallel actions

**Scope** | WhatsApp (WAHA) and Instagram (Instagrapi) | Proposed design | 20 December 2026

Keep one conversational step in charge of customer replies. Let independent business operations run concurrently. Build the action worker first, release background actions next, then add Fork and Join together.

## 1. What a business owner can build

| Builder step | Behaviour | Example |
|---|---|---|
| Offer choices (existing) | Run the one path the customer selects. | Choose pricing or pickup. |
| Business Action | Wait for one approved operation and branch on its outcome. | Confirm a pickup and obtain its reference. |
| Background Action | Queue work and immediately follow Next. Its result is unavailable to later steps. | Notify dispatch after a confirmed pickup. |
| Parallel / Fork | Start all configured operations with the same input snapshot. | Check service coverage and available slots together. |
| Join / Merge | Wait for the group to resolve and follow exactly one outcome. | Offer a slot only when both checks succeeded. |

### Example for both channels

```text
Ask for postcode and date, one question at a time
                 |
              Fork
             /    \
    Check coverage  Look up pickup slots
             \    /
              Join
               |-- Business rejection -> Explain the service limitation -> End
               |-- Error or timeout   -> Explain that availability is unknown -> End
               |
            Success
               |
Condition: is there an available slot?
   No -> Offer another date
   Yes -> Offer choices -> Customer confirms
               |
Business Action: create_pickup
   Rejected or uncertain -> Explain status without promising a booking
   Confirmed -> Background Action: notify_dispatch
             -> Background Action: sync_crm
             -> Send the confirmed booking reference -> End
```

The two background steps enqueue independent jobs. The conversation does not wait for the CRM or staff notification. Neither job can change the customer reply. The booking itself must succeed before confirmation. Initial tests use fixtures and a fixed pair of choices. Dynamically generated menus are separate work.

## 2. Current code and design constraints

- `backend/migrations/pilot_schema.py` defines the unique `one_open_run` index, `runs.node_id`, `runs.revision`, `jobs`, `business_actions` and `action_calls`. Preserve the index and historical migration definitions.
- `worker/engine/turns.py` loads the open run, pins its published flow version, and saves messages and jobs together. Keep this as the only place that moves the conversational cursor.
- `worker/engine/runtime.py` evaluates the graph without network access. Its existing resume logic expects a timer, choice or answer. Add explicit action completion handling before the answer path.
- `worker/worker.py` claims inbound, timer and send jobs with leases. `worker/instagram.py` shares this processor. Run external calls in a separate worker pool to keep both inboxes responsive.
- The frontend has an action inspector and demo definitions. The live store supplies an empty action list. The backend graph validator and capability registry currently exclude action nodes.

**Proposed first release.** Allow 2 to 4 independent read-only actions between a Fork and its paired Join. Each lane contains exactly one action. No nested forks, customer questions, outbound messages, delays or side effects inside lanes. A background action may write only through an approved operation with safe duplicate handling. AI analysis can become a registered action later.

## 3. File-by-file implementation

Paths are relative to the repository root. Files marked **new** are proposed additions. Complete each phase and its tests before enabling the next.

### Phase 1 - Durable business actions

- [ ] **New** `backend/migrations/versions/009_parallel_actions.py` - Base the revision on `008_channel_access`. Add immutable action versions, execution groups and per-call metadata. Reuse `action_calls.operation_id` and the scoped job deduplication index. Add scoped foreign keys, row-level security, tenant grants, due-work indexes and a downgrade that refuses to discard unresolved work.
- [ ] `backend/core/models.py` - Mirror the migration. A group records workspace, application, run, entry revision, fork ID, join ID, expected lane count, deadline, state and completion time. Each call records action version, group or standalone mode, node, lane, input snapshot, output, status and error code. Enforce one group per run, revision and fork, and one call per group and lane.
- [ ] **New** `backend/core/actions.py` and `backend/core/api.py` - Provide application-scoped action listing, configuration and fixture testing using the existing admin dependency. Expose typed fields, availability and action versions. Keep credentials server-side. Resolve endpoints from an approved registry, restrict network destinations and redirects, and cap time and response size.
- [ ] `backend/core/platform_admin.py` - Extend workspace cleanup in foreign-key order. Remove calls before groups, groups before runs, and version records before their action definitions.
- [ ] **New** `worker/engine/actions.py` - Validate mapped inputs, resolve pinned operation versions, validate output and map approved fields. Start with fake coverage, slots, booking, dispatch and CRM adapters. Never put raw provider responses or secrets in logs.
- [ ] **New** `worker/actions.py` - Claim only action jobs using short transactions, leases and skip-locked rows. Check scope, permission, account binding, cancellation and deadlines before dispatch. Commit the claim, perform external I/O outside database locks, then verify lease ownership before saving results. Use bounded concurrency and per-workspace limits.
- [ ] `worker/heartbeat.py` and `worker/monitor.py` - Add a distinct action-worker heartbeat, overdue group checks, queue age and unknown-outcome alerts. Expect this worker only when enabled.

**Exit test.** Two workers racing on one operation produce one accepted result. A worker crash cannot silently repeat a booking. Other customers can still receive messages while an adapter is slow.

### Phase 2 - One blocking action and background work

- [ ] `worker/engine/runtime.py` - Return structured effects alongside existing message output. A blocking action yields a waiting state. A background action emits an enqueue effect and follows Next immediately. Keep the immediate-cycle guard. Preserve existing seven-step semantics.
- [ ] `worker/engine/turns.py` - Persist the run before dependent calls. Insert calls, jobs, messages and run updates in the same transaction. Give each effect a stable identity derived from run, entry revision, node and lane. Background work survives normal End. It cannot resume the run or write conversation variables.
- [ ] `worker/worker.py` - Add a serialized `action_resume` job to the existing inbound/timer ordering rules on both sides of the earlier-job check. Preserve send ordering. A resume must match run ID, entry revision, waiting node, flow version and bot ownership. Ignore stale completions.
- [ ] `backend/core/flows.py` and `backend/providers/registry.py` - Allow `action` and `background` only when enabled and configured. Validate action ownership, mappings, output names and outcome edges in the shared review/publish path. Pin action versions at publication. Keep business operations separate from channel delivery capabilities.

**Exit test.** A failed booking never produces a confirmation. A successful booking can queue two independent background jobs, send its reference and end. A later CRM failure is visible to staff and does not reopen the conversation.

### Phase 3 - Parallel execution and a single continuation

- [ ] **New** `backend/core/parallel_validation.py` - Validate paired Fork and Join IDs, 2 to 4 distinct lane IDs, unique result names, valid destinations and allowed operations. Reject missing joins, shared lane nodes, external entry into a lane, loops within a group, bypass edges, reserved variable names and nested forks. Invoke from `backend/core/flows.py` during both review and publish.
- [ ] `worker/engine/runtime.py` and `worker/engine/turns.py` - At Fork, freeze inputs and schedule every lane. Store Join as the sole waiting node. Use a distinct waiting status and explicit completion event. Never pass a customer reply into Join as an answer.
- [ ] **New** `worker/engine/joins.py` - Lock the group when recording each result. Ignore duplicates. When all lanes settle or the deadline expires, close the group once and insert one uniquely keyed resume job in that transaction. Merge mapped fields in lane order into flat keys such as `coverage.available` and `slots.first`, compatible with the current renderer.
- [ ] `worker/actions.py` - Process deadline jobs even if a lane never returns. Use a proposed 20-second group deadline. At expiry, mark unfinished lanes timed out. Late responses cannot overwrite the chosen outcome. If multiple failures coincide, route in order of timeout, technical error, business rejection, then success.
- [ ] `backend/core/identity.py`, `backend/core/connections.py` and `worker/engine/turns.py` - Pause new dispatch on disconnect. Keep technical deadlines separate from customer reply timers. Recheck identity and permissions before continuation. Cancel pending work on account replacement and suppress stale replies after takeover or cancellation.

**Incoming messages while waiting.** Save each incoming message in the inbox as usual. Mark messages received during an action wait as unconsumed and visible to staff, using the recorded wait interval and inbound receipt time. Do not replay them as answers to a later question. Test both possible processing orders when a reply and completion arrive together.

### Phase 4 - Builder and operations

| File | Change |
|---|---|
| `Frontend/src/lib/yimy/nodeCatalog.js` | Add defaults, labels, summaries and output definitions for Background, Fork and Join. Reuse the existing Action definition. |
| `Frontend/src/lib/yimy/store.jsx` | Load authorized live action metadata per application. Clear it on workspace changes. |
| `Frontend/src/components/yimy/AddStepMenu.jsx` | Show eligible steps and explain when each waits. Allow only approved read actions inside a lane. |
| `Frontend/src/pages/Builder.jsx` | Insert a fork, its lanes and paired join in one undoable edit. Require an explicit source branch. Preserve the former destination on Join success. Copy, delete and undo the group as a unit. |
| `Frontend/src/components/yimy/AutomationCanvas.jsx` and `StepsList.jsx` in the same directory | Draw separate labelled lanes converging on one join. Show the join once in the list. Keep inactive trigger branches out of the layout. |
| `Frontend/src/components/yimy/inspector/Inspector.jsx` and `ActionInspector.jsx` in the same directory | Register editors, expose typed input mapping and distinguish waiting from background behaviour. |
| **New** `Frontend/src/components/yimy/inspector/ParallelInspector.jsx` | Configure lanes, output names, deadline and success, rejection, error and timeout destinations. |
| `Frontend/src/components/yimy/PublishDialog.jsx` | Surface server validation failures with the relevant node or lane. Prevent publication until review succeeds. |
| `Frontend/src/pages/LiveFlows.jsx` and `Frontend/src/lib/yimy/engine.js` | Preview with fixture results only. Never execute real writes from the preview. |
| `backend/core/inbox.py` and `Frontend/src/pages/channels/ChannelInbox.jsx` | Show a scoped activity history with waiting step, lane states, duration and actionable failures. Keep internal job results out of customer messages. |

**Exit test.** A business owner can build, preview, review and publish the example on either channel in a test workspace. Staff can see a failed lane and the selected outcome without inspecting server logs.

## 4. Failure and retry rules

| Situation | Required behaviour |
|---|---|
| Duplicate delivery or worker restart | Reuse the same operation ID and idempotency key. A stale lease holder cannot commit a result. |
| Temporary read failure | Retry within the remaining deadline with bounded backoff. Respect provider retry instructions. |
| Write outcome unknown | Retry only when the remote system guarantees duplicate protection. Otherwise mark for staff review and never claim success. |
| Workspace disabled or account replaced | Prevent new external calls and customer sends. Reconcile any in-flight write before further action. |
| Draft edited during an active run | Continue using the immutable flow and action versions captured for that run. |
| Action worker unavailable | Keep durable jobs, alert staff and resolve overdue groups on recovery. Never report a successful lookup from missing data. |

## 5. Verification and rollout

- [ ] **New** `backend/tests/test_business_actions.py` - Cover authorization, cross-tenant denial, secrets, mapping errors, idempotent retries, cancellation and safe handling of unknown results.
- [ ] **New** `backend/tests/test_parallel_actions.py` - Use isolated PostgreSQL and two workers. Synchronize fake adapters with a barrier to prove overlap. Race completion against timeout, duplicate jobs, disconnect, takeover and an inbound reply. Assert one open run, one continuation and one customer recap.
- [ ] Extend `backend/tests/test_waha.py`, `backend/tests/test_instagram.py` and `backend/tests/test_capabilities.py` - Exercise the same graph through both adapters with mocked external calls. Recheck existing published flows, disabled channels, ordered sending and timeout behaviour.
- [ ] **New** `Frontend/tests/parallel-builder.spec.js` - Add a browser test harness for grouping, undo, invalid graphs, fixture preview and mobile navigation. Run the production build.
- [ ] `backend/README.md` and `cmds` - Document migration, feature flags, action worker startup, recovery and shutdown. Proposed worker command from the repository root is `.\backend\.venv\Scripts\python.exe -m worker.actions`.
- [ ] Deploy additive schema changes first. Deploy compatible workers and API with new publishing disabled. Enable fixture actions in a test workspace, then background actions, then Fork and Join together. Check queue age, duplicate sends, expired groups and unresolved writes before expanding access.
- [ ] Roll back by disabling new publication and new runs using these nodes. Keep compatible workers available to drain or reconcile active work. Restore earlier published flow versions for new conversations. Retain audit records and avoid destructive schema rollback while jobs remain.

**Release decision.** Stop after Phase 2 if customers only need independent notifications or CRM updates. Add Fork and Join when a real customer-facing decision depends on multiple independent results.
