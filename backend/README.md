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


