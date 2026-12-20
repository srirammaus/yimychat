from unittest import TestCase
from uuid import uuid4
from fastapi.testclient import TestClient
from sqlalchemy import select
from core.api import app
from core.db import engine
from core.models import users, platform_audit


class ChannelTest(TestCase):
    def test_overrides(self):
        def register():
            client = TestClient(app)
            client.post("/auth/register", json={"business":"Workspace","email":f"{uuid4()}@example.org","password":str(uuid4())})
            me = client.get("/auth/me").json()
            ws = me["workspaces"][0]
            return client, me["id"], ws["id"], "/apps/" + ws["applications"][0]["id"]
        admin, uid, _, other = register()
        customer, _, tenant, base = register()
        with engine.begin() as conn:
            conn.execute(users.update().where(users.c.id == uid).values(is_platform_admin=True))
        url = "/platform/channels"
        key = "whatsapp.waha"
        path = url + "/" + key
        self.assertEqual(customer.get(url).status_code, 403)
        self.assertEqual(customer.put(path,json={"enabled":False}).status_code,403)
        self.assertEqual(len(admin.get(url).json()["defaults"]),5)
        def set_access(value, ws=tenant):
            self.assertEqual(admin.put(path,json={"enabled":value,"workspace_id":ws}).status_code,204)
        try:
            set_access(False)
            self.assertEqual(customer.post(base+"/waha/pair").status_code,403)
            self.assertTrue(admin.get(other+"/channel-access").json()[key])
            set_access(False,None)
            set_access(True)
            self.assertTrue(customer.get(base+"/channel-access").json()[key])
            self.assertFalse(admin.get(other+"/channel-access").json()[key])
            set_access(None)
            self.assertFalse(customer.get(base+"/channel-access").json()[key])
            with engine.connect() as conn:
                self.assertTrue(conn.scalar(select(platform_audit.c.id).where(platform_audit.c.actor_user_id==uid,
                    platform_audit.c.operation=="inherit:whatsapp.waha")))
        finally:
            set_access(True,None)
