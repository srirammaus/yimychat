"""Exercise a migrated disposable database."""
import unittest
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select

from core.access import COOKIE, create_session
from core.api import app
from core.db import engine
from core.models import applications, connections, platform_audit, users
from core.provision import provision_customer


class AccessTest(unittest.TestCase):
    def test_foreign_connection(self):
        issuer = str(uuid4())
        first = provision_customer(issuer, "A", "Admin A", "A")
        second = provision_customer(issuer, "B", "Admin B", "B")
        client = TestClient(app)
        with engine.begin() as conn:
            a = conn.scalar(select(applications.c.id).where(applications.c.workspace_id == first))
            b = conn.scalar(select(applications.c.id).where(applications.c.workspace_id == second))
            cid = conn.scalar(connections.insert().values(workspace_id=first, application_id=a,
                channel="whatsapp", provider="waha", config_json={}, status="offline",
                capabilities_json={}).returning(connections.c.id))
            tok_a = create_session(conn, issuer, "A")
            tok_b = create_session(conn, issuer, "B")
        self.assertEqual(client.get("/auth/me").status_code, 401)
        client.cookies.set(COOKIE, tok_b)
        self.assertEqual(client.get("/auth/me").json()["workspaces"][0]["applications"][0]["id"], str(b))
        self.assertEqual(client.get(f"/apps/{a}/workspace").status_code, 404)
        self.assertEqual(client.get(f"/apps/{b}/connections/{cid}").status_code, 404)
        self.assertEqual(client.get("/platform/tenants").status_code, 403)
        client.cookies.set(COOKIE, tok_a)
        self.assertEqual(client.get(f"/apps/{a}/connections/{cid}").status_code, 200)
        self.assertEqual(client.get(f"/apps/{a}/workspace").json()["tenant_id"], str(first))
        with engine.begin() as conn:
            conn.execute(users.update().where(users.c.issuer == issuer, users.c.subject == "A")
                .values(is_platform_admin=True))
        self.assertEqual(client.patch(f"/platform/tenants/{second}", json={"status":"disabled"}).status_code, 200)
        with engine.connect() as conn:
            self.assertIsNotNone(conn.scalar(select(platform_audit.c.id).where(
                platform_audit.c.target_tenant_id == second)))
        client.cookies.set(COOKIE, tok_b)
        self.assertEqual(client.get(f"/apps/{b}/workspace").status_code, 404)
        self.assertEqual(client.post("/auth/logout").status_code, 204)
        client.cookies.set(COOKIE, tok_b)
        self.assertEqual(client.get("/auth/me").status_code, 401)

        client.cookies.set(COOKIE, tok_a)
        self.assertEqual(client.delete(f"/platform/tenants/{second}").status_code, 204)
