"""Run only against an isolated test database. No real API calls."""
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import select, func

from core.api import app
from core.db import engine, tenant_session
from core.inbound import enqueue
from core.models import connections, jobs, messages, runs, action_calls, action_groups
from worker import actions
from worker.engine.actions import execute
from worker.worker import process_one


def graph(cid):
    def node(key, kind, config, **edges):
        return dict(id=key, type=kind, config=config, branches=[dict(key=k, to=v) for k,v in edges.items()])

    def op(key, field, source, **params):
        return dict(actionKey="demo_"+key, inputMap=[dict(name=field, **{"from":source})],
                    saveTo=key, **params)

    def routes(success):
        return dict(success=success, business_error="fail", technical_error="fail", timeout="fail")

    return [
        node("trigger","trigger",dict(connectionId=str(cid), keywords=["test"]),match="city"),
        node("city","ask",dict(question="City?", saveTo="city"),valid="fork"),
        node("fork","fork",dict(joinId="join"), a="coverage", b="slots"),
        node("coverage","action",op("coverage","city","city",forkId="fork"), next="join"),
        node("slots","action",op("slots","city","city",forkId="fork"), next="join"),
        node("join","join",dict(forkId="fork"),**routes("book")),
        node("book","action",op("booking","slot","slots.first"),**routes("notify")),
        node("notify","background",op("crm","reference","booking.reference"), next="reply"),
        node("reply","message",dict(blocks=[dict(kind="text", text="Ref {{booking.reference}}")])),
        node("fail","end",{})]


class Parallel(unittest.TestCase):
    def setup_graph(self, provider):
        self.client = TestClient(app)
        response = self.client.post("/auth/register", json={"email": f"{uuid4()}@example.org",
            "password": str(uuid4()), "business": "Actions"})
        self.assertEqual(response.status_code, 204)
        ws = self.client.get("/auth/me").json()["workspaces"][0]
        self.tenant, aid = ws["id"], ws["applications"][0]["id"]
        self.base = "/apps/" + aid
        with engine.begin() as db:
            self.row = db.execute(connections.insert().values(workspace_id=self.tenant, application_id=aid,
                provider=provider, channel="instagram" if provider=="instagrapi" else "whatsapp",
                provider_account_id=str(uuid4().int), identity_status="verified", config_json={},
                capabilities_json={"text":"native", "choices":"fallback"},status="WORKING")
                .returning(connections)).one()
        self.assertEqual(len(self.client.post(self.base+"/actions/enable/fixtures").json()), 5)
        nodes = graph(self.row.id)
        flow = self.client.post(self.base+"/flows",json=dict(name="Parallel",connection_id=str(self.row.id),
            nodes=nodes)).json()
        self.path = self.base+"/flows/"+flow["id"]
        response = self.client.post(self.path+"/publish",json={"revision":0})
        self.assertEqual(response.status_code,200,response.text)

    def test_disable_blocked_for_referenced_actions(self):
        self.setup_graph("waha")
        url = self.base+"/actions/disable/fixtures"
        self.assertEqual(self.client.post(url).status_code,409)
        nodes = graph(self.row.id)
        nodes[0]["branches"][0]["to"] = "fail"
        saved = self.client.put(self.path+"/draft",json=dict(revision=0,nodes=[nodes[0],nodes[-1]]))
        self.assertEqual(saved.status_code,200,saved.text)
        self.assertEqual(self.client.post(url).status_code,409)
        self.assertEqual(self.client.post(self.path+"/publish",json={"revision":1}).status_code,200)
        self.assertEqual(self.client.post(url).json(),[])

    def inbound(self, text):
        with tenant_session(self.tenant) as db:
            enqueue(db,self.row,"123",str(uuid4()),text)

    def turn(self):
        # Keep provider delivery out of integration tests.
        with engine.begin() as db:
            db.execute(jobs.update().where(jobs.c.workspace_id==self.tenant,jobs.c.kind=="send").values(status="done"))
        self.assertTrue(process_one(self.row.provider))
        with engine.connect() as db:
            return db.execute(select(runs).where(runs.c.workspace_id==self.tenant)).one()

    def start(self, provider):
        self.setup_graph(provider)
        self.inbound("test")
        self.assertEqual(self.turn().node_id,"city")
        self.inbound("Chennai")
        self.assertEqual(self.turn().node_id,"join")

    def test_both_transports(self):
        for provider in ("waha","instagrapi"):
            self.start(provider)
            self.inbound("not another answer")
            barrier = Barrier(2, timeout=5)
            def overlap(call, seconds):
                barrier.wait()
                return execute(call, seconds)
            with patch.object(actions,"execute",overlap), ThreadPoolExecutor(2) as pool:
                self.assertTrue(all(pool.map(lambda _:actions.process_one(),range(2))))
            with engine.connect() as db:
                self.assertEqual(len(db.execute(select(jobs).where(jobs.c.workspace_id==self.tenant,
                    jobs.c.kind=="action_resume")).all()),1)
            run = self.turn()
            self.assertEqual(run.node_id,"book")
            self.assertTrue(run.variables_json["coverage.available"])
            self.assertTrue(actions.process_one())
            run = self.turn()
            self.assertIsNotNone(run.ended_at)
            self.assertTrue(actions.process_one())
            with engine.begin() as db:
                texts = db.scalars(select(messages.c.payload_json).where(messages.c.workspace_id==self.tenant,
                    messages.c.direction=="outbound").order_by(messages.c.sequence)).all()
                self.assertEqual(len(texts),2)
                self.assertTrue(texts[1]["text"].startswith("Ref DEMO-"))
                db.execute(jobs.update().where(jobs.c.workspace_id==self.tenant).values(status="done"))
            inbox = self.base + f"/connections/{self.row.id}/inbox"
            data = self.client.get(inbox,params={"conversation":str(run.conversation_id)}).json()
            self.assertEqual(len(data["activity"]),4)
            self.assertEqual(sum(m["during_action"] for m in data["items"]),1)

    def test_deadline_and_late_result(self):
        self.start("waha")
        def late(call, seconds):
            with engine.begin() as db:
                db.execute(action_groups.update().where(action_groups.c.id==call.group_id)
                    .values(deadline=func.now()-timedelta(seconds=1)))
            self.assertTrue(actions.expire())
            return execute(call, seconds)
        with patch.object(actions,"execute",late):
            self.assertTrue(actions.process_one())
        self.assertEqual(self.turn().node_id,"fail")
        with engine.connect() as db:
            self.assertEqual(db.scalars(select(action_calls.c.status).where(
                action_calls.c.workspace_id==self.tenant)).all(),["timeout","timeout"])

    def test_crash_reclaim_and_retry(self):
        self.start("waha")
        original, _ = actions.claim()
        with engine.begin() as db:
            db.execute(action_calls.update().where(action_calls.c.id == original.id)
                .values(lease_until=func.now()-timedelta(seconds=1),due_at=func.now()-timedelta(seconds=1)))
        with patch.object(actions,"execute",return_value=("retry",{},1)):
            self.assertTrue(actions.process_one())
        with engine.begin() as db:
            call = db.execute(select(action_calls).where(action_calls.c.id==original.id)).one()
            self.assertEqual(call.status,"pending")
            self.assertEqual(call.attempts,2)
            self.assertEqual(call.operation_id,original.operation_id)
            db.execute(action_calls.update().where(action_calls.c.id==original.id).values(due_at=func.now()))
        self.assertTrue(actions.process_one())
        self.assertTrue(actions.process_one())
        self.assertEqual(self.turn().node_id,"book")
        with engine.begin() as db:
            db.execute(connections.update().where(connections.c.id==self.row.id).values(status="MISMATCH"))
        with patch.object(actions,"execute") as adapter:
            actions.process_one()
            adapter.assert_not_called()
        with engine.connect() as db:
            self.assertEqual(db.scalar(select(runs.c.status).where(runs.c.workspace_id==self.tenant)), "cancelled")

    def test_switch_account_before_dispatch(self):
        from core.identity import observe
        self.start("instagrapi")
        with tenant_session(self.tenant) as db:
            observe(db,self.row,"WORKING","different")
        with engine.connect() as db:
            self.assertEqual(db.scalar(select(runs.c.status).where(runs.c.workspace_id==self.tenant)), "cancelled")
            self.assertEqual(db.scalars(select(action_calls.c.status).where(
                action_calls.c.workspace_id==self.tenant)).all(),["cancelled","cancelled"])

    def test_invalid_graph(self):
        self.setup_graph("waha")
        nodes=graph(self.row.id)
        for revision, bad in enumerate(["demo_crm","unapproved"]):
            nodes[3]["config"]["actionKey"]=bad
            self.client.put(self.path+"/draft",json=dict(nodes=nodes,revision=revision))
            self.assertEqual(self.client.post(self.path+"/review",json={"revision":revision+1}).status_code,422)
        self.assertEqual(TestClient(app).get(self.base+"/actions").status_code,401)
        nodes=graph(self.row.id)
        nodes[4]["branches"][0]["to"]="reply"
        self.client.put(self.path+"/draft",json=dict(nodes=nodes,revision=2))
        self.assertEqual(self.client.post(self.path+"/review",json={"revision":3}).status_code,422)
        nodes=graph(self.row.id)
        nodes[4]["config"]["saveTo"]="coverage"
        self.client.put(self.path+"/draft",json=dict(nodes=nodes,revision=3))
        self.assertEqual(self.client.post(self.path+"/review",json={"revision":4}).status_code,422)
