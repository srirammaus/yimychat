import unittest
from unittest.mock import patch
from uuid import uuid4
from fastapi.testclient import TestClient
from sqlalchemy import select
from core.api import app
from core.db import engine
from core.models import jobs, messages
from providers import waha


class Integration(unittest.TestCase):
    @patch("providers.containers.endpoint", return_value="http://127.0.0.1:50001")
    @patch("providers.containers.ensure", return_value="http://127.0.0.1:50001")
    @patch.dict("os.environ", WAHA_WEBHOOK_SECRET="fixture", WAHA_API_KEY="fixture")
    def test_registration_and_webhook(self, ensure, endpoint):
        client = TestClient(app)
        account = {"email": f"{uuid4()}@example.org", "password": str(uuid4()), "business": "Laundry"}
        self.assertEqual(client.post("/auth/register", json=account).status_code, 204)
        self.assertEqual(client.post("/auth/register", json=account).status_code, 409)
        client.post("/auth/logout")
        self.assertEqual(client.post("/auth/login", json=dict(account, password="wrongpass")).status_code, 401)
        self.assertEqual(client.post("/auth/login", json=account).status_code, 204)
        ws = client.get("/auth/me").json()["workspaces"][0]
        tenant = ws["id"]
        app_id = ws["applications"][0]["id"]
        with patch.object(waha, "call", side_effect=[{"tier":"PLUS"}, [], {}]):
            cid = client.post(f"/apps/{app_id}/waha/pair").json()["id"]
        url = f"/webhooks/waha/{tenant}/{cid}"
        self.enterContext(patch.object(waha, "inspect_session", return_value=("WORKING", "123456789")))
        event = {"me":{"id":"123456789@c.us"},"session":"default", "event":"message", "payload":{"from":"123@c.us","id":"test","body":"hi"}}
        self.assertEqual(client.post(url, json=event).status_code, 401)
        headers = {"X-Yimy-Token": waha.secret(tenant, cid)}
        for _ in range(2):
            self.assertEqual(client.post(url, headers=headers, json=event).status_code, 200)
        with engine.connect() as conn:
            for table in (messages, jobs):
                self.assertEqual(len(conn.execute(select(table).where(table.c.application_id == app_id)).all()), 1)
        inbox = f"/apps/{app_id}/connections/{cid}/inbox"
        with patch.object(waha, "inspect_session") as inspect:
            thread, = client.get(inbox).json()["items"]
            self.assertEqual(thread["contact"], "123@c.us")
            self.assertEqual(client.get(inbox, params={"conversation": thread["id"]}).json()["items"][0]["text"], "hi")
            self.assertEqual(client.get(f"/apps/{app_id}/waha/{cid}?cached=true").json()["status"], "WORKING")
            inspect.assert_not_called()
        from core.models import connections
        with engine.begin() as conn:
            conn.execute(connections.update().where(connections.c.id == cid).values(status="WORKING"))
        profile = client.get(f"/apps/{app_id}/connections/{cid}/capabilities").json()
        self.assertEqual(profile["choices"], "fallback")
        self.assertIn("choices", profile["steps"])
        self.assertEqual(profile["content"], {"text": "native"})
        base = f"/apps/{app_id}/flows"
        nodes = [{"id":"a", "type":"trigger", "config":{"connectionId":cid,"keywords":["hi"]}, "branches":[{"key":"match","to":"b"}]},
                 {"id":"b", "type":"message", "config":{"blocks":[{"kind":"text","text":"Welcome"}]}, "branches":[]}]
        flow = client.post(base, json={"name":"Welcome","connection_id":cid,"nodes":nodes}).json()
        path = base + "/" + flow["id"]
        nodes[1]["position"] = {"x":50,"y":100}
        draft = {"revision":0,"nodes":nodes}
        self.assertEqual(client.put(path+"/draft", json=draft).status_code, 200)
        self.assertEqual(client.put(path+"/draft", json=draft).status_code, 409)
        result = client.post(path+"/publish", json={"revision":1}).json()
        self.assertEqual(result["version"], 1)
        self.assertEqual(client.post(path+"/publish", json={"revision":1}).json(), result)
        saved = client.get(f"/apps/{app_id}/workspace").json()["flows"][0]
        self.assertEqual(saved["draft_graph"]["nodes"], nodes)
        self.assertEqual(saved["published_version_id"], result["version_id"])

        from worker import worker
        from sqlalchemy import func
        from core.models import runs
        nodes[1] = {"id":"b", "type":"choices", "branches":[], "config":{
            "question":"Choose", "numberedFallback":True, "saveTo":"selection",
            "options":[{"id":"yes","label":"Continue","to":"c"}]}}
        nodes.append({"id":"c","type":"message","config":{"blocks":[{"kind":"text","text":"Old {{selection}}"}]},"branches":[]})
        def publish(rev):
            self.assertEqual(client.put(path+"/draft", json={"revision":rev,"nodes":nodes}).status_code, 200)
            self.assertEqual(client.post(path+"/publish", json={"revision":rev+1}).status_code, 200)

        publish(1)
        with patch.dict("os.environ", WAHA_API_KEY="test"), patch.object(waha, "send") as send:
            send.return_value = ("accepted", "ref", None)
            self.assertTrue(worker.process_one())
            self.assertTrue(worker.process_one())
            self.assertEqual(send.call_args.args[2], "Choose\n1. Continue")
            from datetime import timedelta
            from core.identity import observe
            with engine.begin() as conn:
                row = conn.execute(select(connections).where(connections.c.id == cid)).one()
                timer = select(jobs.c.due_at).where(jobs.c.application_id == app_id, jobs.c.kind == "timer")
                before = conn.scalar(timer)
                mismatch = observe(conn, row, "WORKING", "999999999")
                self.assertEqual(mismatch.status, "MISMATCH")
                self.assertEqual(mismatch.provider_account_id, "123456789")
                conn.execute(connections.update().where(connections.c.id == cid)
                    .values(disconnected_at=func.now() - timedelta(minutes=10)))
            self.assertFalse(worker.process_one())
            with engine.begin() as conn:
                row = conn.execute(select(connections).where(connections.c.id == cid)).one()
                restored = observe(conn, row, "WORKING", "123456789")
                self.assertEqual(restored.status, "WORKING")
                self.assertGreaterEqual(conn.scalar(timer) - before, timedelta(minutes=10))
            nodes[2]["config"]["blocks"][0]["text"] = "New"
            publish(2)
            event["payload"].update(id="reply", body="1")
            client.post(url, headers=headers, json=event)
            self.assertTrue(worker.process_one())
            with patch.object(waha, "inspect_session", return_value=("WORKING", "999999999")):
                self.assertTrue(worker.process_one())
                self.assertEqual(send.call_count, 1)
                self.assertFalse(worker.process_one())
                self.assertEqual(client.get(f"/apps/{app_id}/waha/{cid}").json()["status"], "MISMATCH")
            self.assertEqual(client.get(f"/apps/{app_id}/waha/{cid}").json()["status"], "WORKING")
            with engine.begin() as conn:
                conn.execute(jobs.update().where(jobs.c.application_id == app_id, jobs.c.kind == "send",
                    jobs.c.status == "pending").values(due_at=func.now()))
            send.return_value = ("retry", None, "connect")
            self.assertTrue(worker.process_one())
            self.assertEqual(send.call_args.args[2], "Old yes")
            with engine.begin() as conn:
                conn.execute(jobs.update().where(jobs.c.application_id == app_id,
                    jobs.c.status == "pending").values(due_at=func.now()))
            send.return_value = ("accepted", "ref2", None)
            self.assertTrue(worker.process_one())
            self.assertTrue(worker.process_one())
            self.assertFalse(worker.process_one())
            self.assertEqual(send.call_count, 3)
            with engine.connect() as conn:
                self.assertEqual(conn.scalar(select(runs.c.status).where(runs.c.application_id == app_id)), "completed")

            event["payload"].update(id="second", body="hi")
            client.post(url, headers=headers, json=event)
            self.assertTrue(worker.process_one())
            with engine.begin() as conn:
                conn.execute(jobs.update().where(jobs.c.application_id == app_id, jobs.c.kind == "send",
                    jobs.c.status == "pending").values(created_at=func.now() - timedelta(days=2)))
            self.assertTrue(worker.process_one())
            self.assertEqual(send.call_count, 3)
            event["payload"].update(id="third", body="1")
            client.post(url, headers=headers, json=event)
            self.assertTrue(worker.process_one())
            interrupted = worker.claim()
            with patch.object(waha, "send", side_effect=KeyboardInterrupt):
                with self.assertRaises(KeyboardInterrupt):
                    worker.deliver(interrupted)
            with engine.begin() as conn:
                conn.execute(jobs.update().where(jobs.c.id == interrupted.id).values(lease_until=func.now()))
            self.assertTrue(worker.process_one())
            self.assertEqual(send.call_count, 3)
            with engine.connect() as conn:
                self.assertEqual(conn.scalar(select(jobs.c.status).where(jobs.c.id == interrupted.id)), "review")


    @patch.dict("os.environ", WAHA_API_KEY="test", WAHA_WEBHOOK_SECRET="fixture")
    @patch("providers.containers.ensure", return_value="http://127.0.0.1:50001")
    @patch("providers.waha.call")
    def test_independent_sessions(self, call, ensure):
        from core.models import users, connections
        call.side_effect = [{"tier":"CORE"}, [], {}] * 2
        clients = [TestClient(app), TestClient(app)]
        ids = []
        for client in clients:
            email = f"{uuid4()}@example.org"
            client.post("/auth/register", json={"email":email,"password":str(uuid4()),"business":"Tenant"})
            me = client.get("/auth/me").json()
            workspace = me["workspaces"][0]
            aid = workspace["applications"][0]["id"]
            cid = client.post(f"/apps/{aid}/waha/pair").json()["id"]
            ids.append(cid)
            self.assertEqual(client.get("/platform/sessions").status_code, 403)
        with engine.begin() as conn:
            refs = conn.scalars(select(connections.c.endpoint_ref).where(connections.c.id.in_(ids))).all()
            self.assertEqual(len(set(refs)), 2)
            conn.execute(users.update().where(users.c.id == me["id"]).values(is_platform_admin=True))
        path = f"/apps/{aid}/waha/"
        self.assertEqual(client.post(path + ids[0] + "/disconnect").status_code, 404)
        with engine.begin() as conn:
            conn.execute(connections.update().where(connections.c.id == cid).values(status="FAILED"))
        session = {"name":"default", "status":"FAILED",
                   "config":{"webhooks":[waha.webhook(workspace["id"], cid)]}}
        call.side_effect = [session, [session], session, {}, {"status":"SCAN_QR_CODE"}, "image"]
        with patch("providers.containers.endpoint", return_value="http://127.0.0.1:50001"):
            self.assertEqual(client.post(path + cid + "/recover").json()["status"], "STARTING")
            call.assert_called_with("POST", "/api/sessions/default/restart")
            self.assertEqual(client.get(path + cid).json()["qr"], "image")
        call.side_effect = [[{"name":"default"}], {}]
        with patch("providers.containers.endpoint", return_value="http://127.0.0.1:50001"):
            self.assertEqual(client.post(path + cid + "/disconnect").json()["status"], "DISCONNECTED")
            call.assert_called_with("DELETE", "/api/sessions/default")
            self.assertEqual(client.post(path + cid + "/disconnect").status_code, 200)
            self.assertEqual(client.post(path + cid + "/test", json={"phone":"123456789"}).status_code, 409)
        self.assertEqual(client.post(path + cid + "/recover").json()["status"], "DISCONNECTED")
        admin = clients[-1]
        self.assertEqual(admin.get("/platform/sessions").status_code, 200)
        path = "/platform/sessions/" + workspace["id"] + "/"
        self.assertEqual(admin.post(path + ids[0] + "/release").status_code, 404)
        with patch("providers.containers.inspect_container", return_value=""):
            self.assertEqual(admin.post(path + ids[1] + "/release").json()["status"], "RELEASED")



