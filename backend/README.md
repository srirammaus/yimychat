# Local PostgreSQL foundation

## Migrate the existing Windows PostgreSQL database

From the backend directory with the project virtual environment active, run
`alembic upgrade head`. Run `alembic current` to see the installed revision.
The application and Alembic both load DATABASE_URL from backend/.env when
initializing the database engine. An existing environment variable takes precedence.

## Optional isolated Docker database
From the repository root in PowerShell, set a local password and start PostgreSQL.
Compose binds PostgreSQL to localhost port 5433. Set YIMY_DB_PORT to override it.

```powershell
$env:YIMY_DB_PASSWORD = Read-Host "Local database password"
docker compose up -d --build
docker compose logs migrate
docker compose run --rm migrate alembic current
```

Provision a customer using the issuer and stable subject of their identity. The
command prints the tenant UUID. Repeating it returns the original tenant.

```powershell
docker compose run --rm migrate python -m core.provision local customer-001 "Shop owner" "Laundry"
```

Use a separate Compose project and port for the integration test. It creates
two test tenants. The final command removes only that project's test volume.

```powershell
$env:YIMY_DB_PORT = "55439"
docker compose -p yimychat_foundation_test up -d --build
docker compose -p yimychat_foundation_test run --rm migrate alembic upgrade head
docker compose -p yimychat_foundation_test run --rm migrate python -m unittest discover -s tests
docker compose -p yimychat_foundation_test down -v
```

Run migrations once per deployment before starting tenant operations.
The local owner credential is for trusted provisioning and migrations.
Application code must resolve membership before calling tenant_session.


## Core API and WhatsApp

Run alembic upgrade head and uvicorn core.api:app --reload from backend
with the virtual environment active. Run npm run dev in Frontend and visit
http://localhost:5173/register. Creating an account creates an admin workspace.
Use the same hostname for the UI and API. Configure PUBLIC_ORIGIN and
FRONTEND_ORIGIN for HTTPS deployment. Proxy /api to Core stripping the prefix.

Set WAHA_API_KEY and WAHA_WEBHOOK_SECRET in backend/.env to persistent independent
random secrets. Run the API and worker on the host with Docker Desktop available
and the Docker CLI on PATH. Connect WhatsApp provisions one WAHA Core container
per tenant on demand. Docker assigns a loopback port. Each tenant gets a private
session volume and derived API key. Existing WAHA_URL connections keep using
the original Compose instance. Keep it running while those connections exist.
The default webhook target is http://host.docker.internal:8000. Configure
WAHA_CALLBACK if your API is reachable at a different address from Docker.

KT administrators can manage all sessions under Channels & Connections.
Refresh queries WAHA. Restart starts or restarts the instance or legacy session.
Disconnect deletes the WAHA session. Release also removes a managed container,
retaining its volume and connection record for future pairing. Legacy Compose
containers remain under Compose management. A pending QR uses its own tenant's
resources until disconnected or released.
## Automation worker

From the repository root in a separate terminal run `.\backend\.venv\Scripts\python.exe -m worker.worker`.
Keep the API running for inbound webhooks. The worker checks WAHA every minute
and processes queued work immediately, including pending jobs from earlier sessions.
A send marked review has an unknown result. Inspect delivery_attempts and the
WhatsApp conversation before resolving it. Failed and review sends block subsequent
sends for that conversation to preserve ordering. Use Ctrl+C to stop the process.



## Advanced reply handling

Select **Offer choices** or **Ask for information** and expand **Advanced reply handling**.
With the default settings a wrong number repeats the menu. A rejected answer sends the
existing retry message and repeats the question. Retries are unlimited. Each retry
starts a fresh 30-minute wait. Set **Wait for a reply** to a whole number of minutes
from 1 to 525600 to change the wait for that step.

- **Send retry message only** keeps the same question open without repeating the prompt.
- **Go to another step immediately** follows **Invalid reply** on the first invalid input.
- **Limit invalid replies** works with both retry modes. A limit of 3 follows
  **Retry limit reached** on the third invalid input. The counter belongs to this
  conversation and resets when the step is entered again.
- **No reply** follows the timeout destination when the wait expires. Leaving it
  unconnected ends the run. Use the destination selectors to reuse an existing
  step, or use **Add step** to create one on the selected branch.

Restart the main worker (WhatsApp and official Instagram) and the Instagrapi worker
if used before publishing new reply rules. Existing published flows keep their
settings. Retry counts use the existing per-run waiting state, so no migration is needed.

## Offer choices and typed replies

Apply migration `015_choice_intent` with `alembic upgrade head` in the backend
directory. Restart the API, then `worker.intent`, then `worker.worker` and
`worker.instagram` if using the unofficial pilot. Existing menus accept numbers
and labels by default. AI stays off until enabled and published for that step.

1. Open **Offer choices**. Set option 1 to **Pricing** and option 2 to **Book pickup**.
   Connect each to its own response. A reply of `2`, `Book pickup` or `bookpickup`
   selects the second option. Numbers always work. Turn off **Match option labels**
   and **Match aliases** and leave AI off for a numbers-only menu.
2. Under Pricing, enter `cost, rates, price list` as aliases. These are extra
   whole replies. `Rates` matches locally, while `What are your rates?` needs
   its own alias or AI. Use up to 20 aliases per option, each up to 100 characters.
   **Test a reply locally** shows what matched without making requests.
3. Under **Choice recognition**, optionally enable **Recognise choices with AI**.
   Use up to 30 static option labels, each up to 150 characters. Descriptive labels
   help the provider distinguish options. The trigger's AI setting is independent.
   Review and publish, then start a new conversation to test a paraphrase.

All three methods save the same option ID. A wrong number or ambiguous local
match goes straight to invalid reply handling. Unavailable AI, a provider error,
timeout or unclear result follows the same retry or branch settings. Only silence
uses the **No reply** timer. A result is valid only for the original run and wait.

## Business actions and parallel workflows

Run `alembic upgrade head` from the backend directory before starting the updated
API and workers. Dashboard registration requires migration `014_action_registry`.
Restart the API, WAHA worker, Instagram worker and monitor. In a separate terminal at
the repository root run ` .\backend\.venv\Scripts\python.exe -m worker.actions `.
Use Ctrl+C to stop it. Monitor checks its heartbeat when actions are configured.
No Redis or separate database is required.

### Try a demo

1. Open Setup → Business Actions and choose Enable demo actions.
   This installs five named fixtures only for the current application. The fixtures
   never contact a booking system, CRM or driver. Publishing a flow can still send
   real channel messages. Use a test connection.
2. In a draft add Ask for information, save the answer as `city`, then choose
   its valid-answer branch and add Parallel / Fork. A paired join and two read
   lanes appear. Select the lanes and use Check coverage and Find pickup slots.
   Map each input to `city`. Set result names to `coverage` and `slots`.
3. On the Join connect all four outcomes. Success can lead to a Condition that
   compares `coverage.available` with `true`. The other three outcomes can share
   an end step. Try Chennai for an available 10:00 slot or Pune for no coverage.
   Use `{{slots.first}}` in a message. Ask the customer to confirm before a booking.
4. On confirmation, add Business Action with Create sample pickup. Map `slot`
   to `slots.first` and name the result `booking`. Connect all outcomes. On success
   add two Background Actions with driver and CRM fixtures. Each takes
   `booking.reference` as input. Send a recap with `{{booking.reference}}`.
5. Preview shows simulated routing for a selected outcome without running adapters.
   It does not simulate a complete conversation. Review checks actual graph topology.
   Inbox > conversation > Business activity shows recent operations and errors.
   Messages received during a blocking operation remain in the inbox for staff.

### Register a real service

#### Superadmin dashboard

1. Keep the same stable `AI_MASTER_ENCRYPTION_KEY` in the API and action worker.
   Changing this key without migrating saved credentials makes existing tokens unreadable.
   After deployment restart the action worker once. Later registrations are read from
   PostgreSQL and require no restart.
2. Open **Setup → Action Registry** as a platform administrator. Choose the workspace
   and application, then **Register API**. Use a trusted public HTTPS URL on port 443
   without a query, fragment or embedded credentials. Paste the bearer token in its own field.
3. For a coverage lookup, use key `coverage_v1`, GET, input `city`, and output
   `available:boolean`. The service should accept a city query parameter and return a
   JSON object such as `{"available":true}`. The form also accepts comma-separated
   fields and the types `number` and `string`.
4. Choose **Test lookup** and send sample data to the registered service. A passing
   result confirms the declared fields and types. Both true and false are valid
   boolean values. For POST, use a sandbox workflow. Only enable automatic retries
   if the provider honors the Idempotency-Key header.
5. In the selected application, choose **Business Actions → Load registered actions**.
   This loads every enabled registration for that application. In the builder, use
   **Business Action**, map the saved city answer to `city`, set the result name to
   `coverage` and branch on `coverage.available` after success. Also connect the
   rejection, technical error and timeout paths.
6. Use **Replace token** for credential changes. For a new URL or schema, add a
   new versioned key, migrate drafts and published flows, and let active calls finish
   before disabling the old registration. Re-enabling requires another workspace load.

#### Optional environment registration

Existing server-managed actions still work. Supply YIMY_ACTION_REGISTRY as a single
JSON object in the backend environment, keyed by application UUID. Use the same
environment in the API and workers. The following entry is illustrative.

```json
{"APP_UUID":{"coverage_v1":{"name":"Coverage","url":"https://service.example/coverage","tokenEnv":"YIMY_TOKEN_COVERAGE","readOnly":true,"idempotent":true,"inputs":["city"],"outputs":{"available":"boolean"}}}}
```

Set the referenced token separately. Never place credentials in URLs or drafts.
Use approved fixed HTTPS endpoints and restrict deployment egress to those hosts.
After restarting, select Load registered actions. Inputs are nonempty strings from
saved variables. Lookups use GET query parameters. Writes use POST JSON with a
stable Idempotency-Key. The adapter sends a Bearer token, rejects redirects and
reads up to 64 KiB of JSON. Outputs are allowlisted string, number or boolean fields.
Version a changed endpoint or schema with a new key. Each published snapshot pins
the definition and credential reference. A changed or removed definition fails closed.
Keep previous definitions available until old runs drain. Demo and live actions
cannot be mixed in a single workflow.

An individual action waits for its outcome. Background writes require idempotency.
Fork supports two to four read-only lanes with distinct result names. The default
deadline is 20 seconds. A deadline takes precedence over technical failure, business
rejection and success. Retries use a stable operation ID and a three-attempt limit.
Treat a timed-out write as unconfirmed. Reconcile review records against the remote
service by operation ID before any manual repeat. There is no automatic compensation.
Never use a background write as proof of a booking.

### Rollout and rollback

Set YIMY_ACTIONS=0 in API and channel workers to block new action publication and
new action runs. Existing runs and pending operations drain using compatible workers.
Enable application by application via the catalogue. Retain the action worker
during rollback, check action_groups for unresolved waits and action_calls for
review states. Re-publish a compatible earlier graph before removing support.
Retain the additive migration and back up history before any schema downgrade.

Run backend tests only against disposable migrated PostgreSQL databases with
the repository root and backend on PYTHONPATH. With Vite on localhost:5173, Chrome
and playwright-core installed, run `node tests/parallel-builder.cjs` from Frontend.
It intercepts API calls and tests both channel editors using mock drafts.

## Optional AI intent recognition

Migration 010 starts with intent recognition off. Only Superadmins can manage AI.
Existing flows continue to use keywords and default replies. No model writes replies.

1. Migration 011 supports encrypted credentials. Keep AI_MASTER_ENCRYPTION_KEY
   in the ignored backend/.env file or the server environment. Generate a Fernet
   key once per deployment and supply the same value to the API and intent worker.
   Back it up separately from the database. Replacing it without re-encrypting
   existing keys makes them unreadable. Existing variable references still work.
2. Upgrade the database with alembic upgrade head from backend, restart the API,
   channel workers and monitor, then run the following from the repository root
   in a separate terminal.

       .\backend\.venv\Scripts\python.exe -m worker.intent

3. In Setup > AI Management, add AI_CHANNEL_1 using the NVIDIA preset.
   Enter the API key, save and test the connection. Use the sample intent tester with fictional
   text. Tests call the provider and may incur charges, but never create chats,
   send messages or count against the live routing budget.
4. Select Use for intent, confirm the destination, then allow the workspace
   access to this provider and set its daily limit. A provider approval applies
   to all its versions and aliases. The shared workspace request count resets
   at midnight UTC. It counts queued attempts, including failures. Token totals
   include only reported usage. This limit is not a billing cap.
5. In a connected Instagram or WhatsApp automation, enable Recognise intent
   with AI. Enter a name, description, one to five fictional examples, at least
   one keyword and a Keyword matched destination. Review and publish.
6. Test an explicit keyword, a paraphrase, an unrelated question and a reply
   to a running conversation. AI-enabled triggers send unmatched opening text,
   intent descriptions, names and examples. AI-enabled menus send unmatched
   reply text, static labels and enabled aliases. Both use the same approval,
   provider, timeout and daily limit. Customer text can contain personal information.
   Confirm permission before enabling any workspace. No chat history is sent.

The worker makes at most one attempt per message. More than 30 eligible
triggers, messages over 2,000 characters, no match, invalid output, timeout or
exhausted quota use the trigger default or silence for opening messages and
invalid reply handling for menu replies. If the intent worker stops,
the channel worker can resume after the timeout plus two seconds. Monitor checks
its heartbeat when a connection is selected. Refresh AI Management to check
status, usage and changes. Turn off stops new classifications. It cannot recall
a request already sent. Existing runs and keywords continue.

To change providers, add another connection, e.g. AI_CHANNEL_2 with an OpenAI
chat-compatible model. For a different service choose Custom and enter the
public HTTPS base URL without /chat/completions. Custom endpoints use port 443
and separate workspace approvals per URL. Use only services approved to receive
customer messages. Enter a fresh key whenever the destination changes.
Editing creates an inactive revision. Leave the key blank to keep it for the
same destination. Test each revision before switching. Earlier versions retain
their encrypted keys for rollback. Revoke retired keys with the provider.
Provider key changes in Superadmin do not require a process restart.

Tests use disposable PostgreSQL databases and intercepted provider requests.
The browser fixture runs from Frontend with node tests/ai-management.cjs.


## Official Instagram messaging

See [Meta Unified Login setup](../docs/instagram-unified-login.md) for callback URLs, credentials, workspace access and an end-to-end test. The main worker handles this channel. The separate Instagrapi worker remains available for the unofficial pilot.
