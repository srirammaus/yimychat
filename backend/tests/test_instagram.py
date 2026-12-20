import unittest
from datetime import datetime, timezone, timedelta
from types import SimpleNamespace as Obj
from unittest.mock import patch
from uuid import uuid4
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import select
from core.api import app
from core.db import engine
from core.models import instagram_sessions, messages
from worker.instagram import poll
from worker.worker import process_one


class InstagramTest(unittest.TestCase):
    @patch("providers.instagram.client_for")
    def test_text_roundtrip(self, factory):
        client = TestClient(app)
        client.post("/auth/register", json={"email": f"{uuid4()}@example.org", "password": str(uuid4()), "business":"Pilot"})
        aid = client.get("/auth/me").json()["workspaces"][0]["applications"][0]["id"]
        base = f"/apps/{aid}"
        path = base + "/instagrapi"
        data = {"username":"pilot", "password":"private"}
        self.assertEqual(client.post(path+"/connect", json=data).status_code, 403)
        self.enterContext(patch.dict("os.environ", INSTAGRAM_SESSION_KEY=Fernet.generate_key().decode()))
        ig = factory.return_value
        ig.get_settings.return_value = {"cookies":{"sessionid":"sensitive"}}
        ig.account_info.return_value = Obj(pk=123, username="pilot")
        ig.direct_send.return_value = Obj(id="reply")
        cid = client.post(path+"/connect", json=data).json()["id"]
        with engine.connect() as conn:
            self.assertNotIn(b"sensitive", conn.scalar(select(instagram_sessions.c.ciphertext).where(
                instagram_sessions.c.connection_id == cid)))
        nodes = [{"id":"a","type":"trigger","config":{"connectionId":cid,"keywords":["hi"]},"branches":[{"key":"match","to":"b"}]},
                 {"id":"b","type":"message","config":{"blocks":[{"kind":"text","text":"Welcome"}]},"branches":[]}]
        flow = client.post(base+"/flows", json={"name":"Welcome","connection_id":cid,"nodes":nodes}).json()
        url = base+"/flows/"+flow["id"]
        self.assertEqual(client.put(url+"/draft",json={"revision":0,"nodes":nodes}).status_code,200)
        self.assertEqual(client.post(url+"/publish",json={"revision":1}).status_code,200)
        def dm(mid, own=False, days=0):
            return Obj(id=mid, item_type="text", text="hi", user_id="123" if own else "456",
                       is_sent_by_viewer=own, timestamp=datetime.now(timezone.utc)-timedelta(days=days))
        ig.direct_threads.return_value = [Obj(canonical=True,pending=False,users=[Obj(pk=456)],
            messages=[dm("new"), dm("old",days=2), dm("mine",True)])]
        poll()
        poll()
        with engine.connect() as conn:
            self.assertEqual(conn.scalars(select(messages.c.provider_event_id).where(messages.c.connection_id==cid)).all(), ["new"])
        self.assertFalse(process_one())
        self.assertTrue(process_one("instagrapi"))
        from core.models import channel_overrides, applications
        with engine.begin() as conn:
            tenant = conn.scalar(select(applications.c.workspace_id).where(applications.c.id == aid))
            conn.execute(channel_overrides.insert().values(workspace_id=tenant, key="instagram.instagrapi", enabled=False))
        self.assertFalse(process_one("instagrapi"))
        ig.direct_send.assert_not_called()
        self.assertEqual(client.post(path+"/connect", json=data).status_code, 403)
        self.assertFalse(client.get(base+"/connections/"+cid).json()["connected"])
        with engine.begin() as conn:
            conn.execute(channel_overrides.delete().where(channel_overrides.c.workspace_id==tenant))
        self.assertTrue(process_one("instagrapi"))
        ig.direct_send.assert_called_once_with("Welcome", user_ids=[456])
        ig.account_info.return_value = Obj(pk=999,username="pilot")
        poll()
        self.assertEqual(client.get(path).json()["status"], "MISMATCH")
        self.assertEqual(client.post(path+"/connect",json=data).status_code,409)
        self.assertEqual(client.post(path+"/"+cid+"/disconnect").status_code,200)
        self.assertEqual(client.get(path).json()["status"], "DISCONNECTED")
        ig.logout.assert_called_once()
