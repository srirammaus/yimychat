"""Use a disposable database with no external delivery workers."""
import unittest
import json
import httpx
from uuid import uuid4
from unittest.mock import patch

from sqlalchemy import select, text

from core.db import engine, tenant_session
from core.inbound import enqueue
from core.models import connections, jobs, messages
from test_platform_ai import BASE, setup_ai, add, switch, respond
from worker import intent
from worker.worker import process_one


class Routing(unittest.TestCase):
    def tearDown(self):
        with tenant_session(self.tenant) as db:
            db.execute(jobs.update().values(status="done"))

    def setup_flow(self, provider, menu=False):
        self.enterContext(patch("worker.worker.deliver", side_effect=AssertionError("Unexpected send")))
        client, ws, self.stream = setup_ai(self)
        self.client, self.tenant = client, ws["id"]
        aid = ws["applications"][0]["id"]
        vid = add(client)
        client.post(BASE+"/versions/"+vid+"/test")
        self.assertEqual(switch(client,vid).status_code,200)
        self.vid = vid
        self.stream.reset_mock()
        with engine.begin() as db:
            self.row = db.execute(connections.insert().values(workspace_id=self.tenant, application_id=aid,
                provider=provider, channel="instagram" if provider=="instagrapi" else "whatsapp",
                provider_account_id=str(uuid4().int), identity_status="verified", config_json={},
                capabilities_json={"text":"native","choices":"fallback"},status="WORKING")
                .returning(connections)).one()
        def node(key,kind,config,**edges):
            return dict(id=key,type=kind,config=config,branches=[dict(key=k,to=v) for k,v in edges.items()])
        nodes = [
            node("start","trigger",dict(connectionId=str(self.row.id),keywords=["pickup"],aiIntent=True,
                intentName="Pickup",intentDescription="Book collection",intentExamples=["Get my clothes"],
                defaultReply=True),match="ask",default="fallback"),
            node("ask","ask",dict(question="City?",saveTo="city"),valid="end"),
            node("end","end",{}),
            node("fallback","message",dict(blocks=[dict(kind="text",text="Fallback")]))]
        if menu:
            nodes[0]["config"]["aiIntent"] = False
            nodes[1] = node("ask","choices",dict(question="Choose",saveTo="choice",aiIntent=True,
                numberedFallback=True,invalidReplyMode="branch",options=[
                    dict(id="price",label="Pricing",aliases=["cost","rates"],to="end"),
                    dict(id="book",label="Book pickup",to="booked")]),invalid="fallback")
            nodes.append(node("booked","message",dict(blocks=[dict(kind="text",text="Booked {{choice}}")])))
        base = "/apps/"+aid+"/flows"
        flow = client.post(base,json=dict(name="Collect",connection_id=str(self.row.id),nodes=nodes)).json()
        path = base+"/"+flow["id"]+"/publish"
        self.assertEqual(client.post(path,json={"revision":0}).status_code,422)
        res = client.put(BASE+"/workspaces/"+self.tenant,json=dict(provider="nvidia",enabled=True,daily_limit=2))
        self.assertEqual(res.status_code,200,res.text)
        res = client.post(path,json={"revision":0})
        self.assertEqual(res.status_code,200,res.text)

    def step(self, body=None, sender="123"):
        with tenant_session(self.tenant) as db:
            db.execute(jobs.update().where(jobs.c.workspace_id==self.tenant,jobs.c.kind=="send").values(status="done"))
            if body:
                enqueue(db,self.row,sender,str(uuid4()),body)
        self.assertTrue(process_one(self.row.provider))

    def output(self):
        with tenant_session(self.tenant) as db:
            return [m["text"] for m in db.scalars(select(messages.c.payload_json).where(messages.c.direction=="outbound"))]

    def test_menu_local_then_ai(self):
        self.setup_flow("waha",menu=True)
        for i, reply in enumerate(["2","BOOKpickup","Rates","99"]):
            self.step("pickup",str(i))
            self.step(reply,str(i))
        self.stream.assert_not_called()
        self.assertEqual(self.output().count("Booked book"),2)
        self.assertEqual(self.output().count("Fallback"),1)
        respond(self.stream,"C2")
        self.step("pickup")
        self.step("Could someone collect my laundry?")
        self.assertTrue(intent.process_one())
        self.step()
        self.stream.assert_called_once()
        sent = json.loads(self.stream.call_args.kwargs["json"]["messages"][1]["content"])
        self.assertEqual(sent["candidates"],{"C1":{"name":"Pricing","examples":["cost","rates"]},
                                                "C2":{"name":"Book pickup","examples":[]}})
        self.assertEqual(self.output().count("Booked book"),3)

    def test_menu_provider_error_invalid_code_and_limit(self):
        self.setup_flow("waha",menu=True)
        for i in range(3):
            self.step("pickup",str(i))
            self.step("Free text",str(i))
            if i < 2:
                if i == 0:
                    self.stream.return_value.__enter__.return_value = httpx.Response(503,
                        request=httpx.Request("POST","https://example.org"))
                else:
                    respond(self.stream,"C99")
                self.assertTrue(intent.process_one())
                self.step()
            self.assertEqual(self.output().count("Fallback"),i+1)
        self.assertEqual(self.stream.call_count,2)

    def test_menu_revoked_after_result(self):
        self.setup_flow("instagrapi",menu=True)
        self.step("pickup")
        self.step("Please arrange collection")
        self.assertTrue(intent.process_one())
        switch(self.client,None)
        self.step()
        self.assertIn("Fallback",self.output())

    def test_menu_stale_wait_and_worker_timeout(self):
        self.setup_flow("waha",menu=True)
        self.step("pickup")
        self.step("Collect it")
        with tenant_session(self.tenant) as db:
            db.execute(text("UPDATE runs SET revision=revision+1 WHERE ended_at IS NULL"))
        self.assertTrue(intent.process_one())
        self.step()
        self.step("pickup","456")
        self.step("How much?","456")
        with tenant_session(self.tenant) as db:
            db.execute(text("UPDATE ai_decisions SET deadline=now() WHERE status='pending'"))
            db.execute(text("UPDATE jobs SET lease_until=now() WHERE status='running'"))
        self.step()
        self.assertFalse(intent.process_one())
        self.stream.assert_not_called()
        self.assertEqual(self.output().count("Fallback"),2)

    def test_menu_no_match_and_unexpected_success_status(self):
        self.setup_flow("waha",menu=True)
        for code in [200,201]:
            self.step("pickup",str(code))
            self.step("Something else",str(code))
            self.stream.return_value.__enter__.return_value = httpx.Response(code,
                request=httpx.Request("POST","https://example.org"),
                json={"choices":[{"message":{"content":"NONE" if code == 200 else "C2"}}]})
            self.assertTrue(intent.process_one())
            self.step()
        self.assertEqual(self.output().count("Fallback"),2)

    def test_match(self):
        self.setup_flow("instagrapi")
        self.step("Collect my laundry")
        self.assertFalse(self.output())
        self.assertTrue(intent.process_one())
        self.assertFalse(intent.process_one())
        self.step()
        self.assertEqual(self.output(),["City?"])
        self.step("Chennai")
        self.step("pickup","456")
        self.assertEqual(self.output(),["City?","City?"])
        self.stream.assert_called_once()

    def test_fallback(self):
        self.setup_flow("waha")
        respond(self.stream,"NONE")
        self.step("Other")
        self.assertTrue(intent.process_one())
        self.step()
        self.step("Another","456")
        switch(self.client,None)
        self.assertTrue(intent.process_one())
        self.step()
        self.assertEqual(self.output(),["Fallback","Fallback"])
        self.stream.assert_called_once()

    def test_revoked_during_request(self):
        self.setup_flow("waha")
        self.step("Can you get my clothes?")
        def revoke(*args, **kwargs):
            response = self.client.put(BASE+"/workspaces/"+self.tenant,
                json=dict(provider="nvidia",enabled=False,daily_limit=2,revision=1))
            self.assertEqual(response.status_code,200)
            return self.stream.return_value
        self.stream.side_effect = revoke
        self.assertTrue(intent.process_one())
        self.step()
        self.step("Another enquiry","456")
        self.assertEqual(self.output(),["Fallback","Fallback"])
        self.stream.assert_called_once()

    def test_simulation(self):
        self.setup_flow("instagrapi")
        url = BASE+"/versions/"+self.vid+"/simulate"
        sample = dict(connection_id=str(self.row.id),message="pickup")
        self.assertEqual(self.client.post(url,json=sample).json()["status"],"keyword")
        self.stream.assert_not_called()
        sample["message"]="Can you get my clothes?"
        self.assertEqual(self.client.post(url,json=sample).json()["name"],"Pickup")
        with tenant_session(self.tenant) as db:
            self.assertEqual(db.scalar(text("SELECT count(*) FROM conversations")),0)
            self.assertEqual(db.scalar(text("SELECT count(*) FROM jobs")),0)

    def test_expired_and_budget(self):
        self.setup_flow("waha")
        self.step("Collect my shirts")
        with tenant_session(self.tenant) as db:
            db.execute(text("UPDATE ai_decisions SET deadline=now()"))
            db.execute(text("UPDATE jobs SET lease_until=now() WHERE status='running'"))
        self.step()
        self.assertFalse(intent.process_one())
        respond(self.stream,"C42")
        self.step("Unknown","234")
        intent.process_one()
        self.step()
        self.step("Over budget","345")
        self.assertEqual(self.output(),["Fallback"]*3)
        self.stream.assert_called_once()

    def test_order_and_isolation(self):
        self.setup_flow("instagrapi")
        self.step("Can you get my laundry?")
        with tenant_session(self.tenant) as db:
            enqueue(db,self.row,"123",str(uuid4()),"Chennai")
        self.assertFalse(process_one(self.row.provider))
        _,other,_ = setup_ai(self)
        with tenant_session(other["id"]) as db:
            self.assertFalse(db.scalar(text("SELECT count(*) FROM ai_decisions")))
            self.assertFalse(db.scalar(text("SELECT count(*) FROM ai_intent_access")))
        self.assertTrue(intent.process_one())
        self.step()
        self.step()
        self.assertEqual(self.output(),["City?"])
