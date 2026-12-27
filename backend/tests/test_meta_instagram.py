"""Run in a disposable PostgreSQL database. No live Meta traffic."""
import hmac
import httpx
import json
import os
import time
import unittest
from urllib.parse import urlsplit, parse_qs
from unittest.mock import patch
from uuid import uuid4

from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import text

from core.api import app
from core.db import engine
from core.seed_automations import seed
from providers import meta_instagram as meta
from worker.worker import expire_meta_sessions, process_one


class Transport(unittest.TestCase):
    def test_graph_request(self):
        with patch("httpx.HTTPTransport.handle_request",return_value=httpx.Response(200,json={"message_id":"9"})) as request:
            result=meta.send({"account":"123","token":"dummy"},"678","Hello")
            self.assertEqual(result,("accepted","9",None))
            sent=request.call_args.args[0]
            self.assertEqual(sent.url.host,"graph.facebook.com")
            self.assertTrue(sent.url.path.endswith("/123/messages"))
            self.assertEqual(sent.headers["authorization"],"Bearer dummy")
            self.assertEqual(json.loads(sent.content)["recipient"],{"id":"678"})
            self.assertEqual(meta.send({"account":"1","token":"k"},"2","x"*1001)[0],"failed")
            request.assert_called_once()


class Official(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, META_IG_APP_ID="123", META_IG_APP_SECRET="secret",
            META_IG_CONFIG_ID="456",META_IG_TOKEN_KEY=Fernet.generate_key().decode(),
            META_IG_VERIFY_TOKEN="verify",META_IG_PUBLIC_URL="https://test.example"))
        self.client=TestClient(app)
        self.client.post("/auth/register",json=dict(business="Example",email=f"{uuid4()}@example.org",password=str(uuid4())))
        ws=self.client.get("/auth/me").json()["workspaces"][0]
        self.tenant=ws["id"]
        self.app=ws["applications"][0]["id"]
        self.base="/apps/"+self.app
        self.url=self.base+"/instagram-meta"
        self.account=str(uuid4().int)
        self.assertEqual(self.client.post(self.url+"/login").status_code,403)
        with engine.begin() as db:
            db.execute(text("INSERT INTO channel_overrides VALUES (:w,'instagram.meta',true)"),dict(w=ws["id"]))
        self.api=self.enterContext(patch.object(meta,"graph",side_effect=self.graph))

    def graph(self, method, path, token=None, **kwargs):
        if path=="oauth/access_token":
            self.assertEqual(kwargs["params"]["code"],"example")
            return 200,dict(access_token="fake-ig-token",expires_in=3600)
        self.assertEqual(token,"fake-ig-token")
        if path==self.account:
            return 200,dict(id=self.account)
        if path=="me":
            return 200,dict(client_business_id="987")
        if path=="me/assigned_instagram_accounts":
            return 200,dict(data=[dict(id=self.account,username="tester")])
        if path==self.account+"/subscribed_apps":
            return 200,dict(success=True)
        if path==self.account+"/messages":
            self.assertEqual(kwargs["json"]["recipient"],dict(id="876"))
            return 200,dict(message_id=str(uuid4()))
        raise AssertionError(path)

    def connect(self):
        response=self.client.post(self.url+"/login").json()
        q=parse_qs(urlsplit(response["url"]).query)
        self.assertEqual(q["config_id"],["456"])
        params=dict(code="example",state=q["state"][0])
        callback=self.client.get(meta.CALLBACK,params=params,follow_redirects=False)
        ticket=callback.headers["location"].split("=")[-1]
        self.assertNotIn("fake-ig-token",ticket)
        replay=self.client.get(meta.CALLBACK,params=params,follow_redirects=False)
        self.assertTrue(replay.headers["location"].endswith("cancelled"))
        body=dict(ticket=ticket)
        self.assertEqual(self.client.post(self.url+"/accounts",json=body).json()[0]["id"],self.account)
        body["account"]=self.account
        result=self.client.post(self.url+"/connect",json=body)
        self.assertEqual(result.status_code,200,result.text)
        self.cid=result.json()["id"]
        self.assertEqual(self.client.post(self.url+"/connect",json=body).status_code,409)
        self.assertEqual(self.client.get(self.url).json()["status"],"WORKING")
        self.assertNotIn("fake-ig-token",self.client.get(self.base+"/workspace").text)
        self.api.reset_mock()

    def event(self,mid="a",body="hi",**flags):
        event=dict(sender={"id":"876"},recipient={"id":self.account},timestamp=int(time.time()*1000),
                   message=dict(mid=mid,text=body,**flags))
        raw=json.dumps(dict(object="instagram",entry=[dict(id=self.account,messaging=[event])])).encode()
        headers={"X-Hub-Signature-256":"sha256="+hmac.digest(b"secret",raw,"sha256").hex()}
        self.assertEqual(self.client.post(meta.WEBHOOK,content=raw,headers=headers).status_code,200)

    def test_idle_expiry(self):
        self.connect()
        expire_meta_sessions()
        self.assertEqual(self.client.get(self.url).json()["status"], "WORKING")
        self.client.post(self.url+"/login")
        with engine.begin() as db:
            db.execute(text("UPDATE meta_ig_tokens SET expires_at=now() WHERE connection_id=:id"), dict(id=self.cid))
            db.execute(text("UPDATE meta_ig_login SET expires_at=now() WHERE application_id=:app"), dict(app=self.app))
        expire_meta_sessions()
        with engine.connect() as db:
            self.assertFalse(db.scalar(text("SELECT 1 FROM meta_ig_login WHERE application_id=:app"), dict(app=self.app)))
        self.assertEqual(self.client.get(self.url).json()["status"], "VERIFY")
        self.api.assert_not_called()

    def test_webhook_and_delivery(self):
        self.connect()
        check=self.client.get(meta.WEBHOOK,params={"hub.mode":"subscribe","hub.verify_token":"verify","hub.challenge":"12345"})
        self.assertEqual(check.text,"12345")
        self.assertEqual(self.client.post(meta.WEBHOOK,json={}).status_code,403)
        nodes=[
            dict(id="start",type="trigger",config=dict(connectionId=self.cid,keywords=["hi"]),branches=[dict(key="match",to="ask")]),
            dict(id="ask",type="ask",config=dict(question="City?",saveTo="city"),branches=[dict(key="valid",to="thanks")]),
            dict(id="thanks",type="message",config=dict(blocks=[dict(kind="text",text="Thanks")]),branches=[])]
        path=self.base+"/flows"
        fid=self.client.post(path,json=dict(name="Official",connection_id=self.cid,nodes=nodes)).json()["id"]
        res=self.client.post(path+"/"+fid+"/publish",json={"revision":0})
        self.assertEqual(res.status_code,200,res.text)
        self.event("ignore",is_echo=True)
        self.event()
        self.event()
        self.assertTrue(process_one("meta"))
        self.assertTrue(process_one("meta"))
        self.assertFalse(process_one("meta"))
        self.api.assert_called_once()
        self.assertEqual(self.api.call_args.kwargs["json"]["message"]["text"],"City?")
        self.event("b","Chennai")
        self.assertTrue(process_one("meta"))
        with engine.begin() as db:
            db.execute(text("UPDATE conversations SET meta_last_inbound=now()-interval '25 hours' WHERE connection_id=:id"),dict(id=self.cid))
        self.assertTrue(process_one("meta"))
        self.api.assert_called_once()
        inbox=self.base+"/connections/"+self.cid+"/inbox"
        chats=self.client.get(inbox).json()["items"]
        self.assertEqual(len(chats),1)
        messages=self.client.get(inbox,params={"conversation":chats[0]["id"]}).json()["items"]
        self.assertEqual([m["text"] for m in messages],["hi","City?","Chennai","Thanks"])
        self.assertEqual(messages[-1]["delivery_state"],"expired")
        self.assertTrue(self.client.post(self.url+"/"+self.cid+"/disconnect").json()["unsubscribed"])
        self.event("c")
        self.assertFalse(process_one("meta"))

    def test_official_seeder(self):
        self.connect()
        self.assertIn("CREATED",seed(self.tenant,self.app,"instagram-meta"))
        self.assertIn("unchanged",seed(self.tenant,self.app,"instagram-meta"))

    def test_gateway(self):
        from core.meta_gateway import app as gateway
        client=TestClient(gateway)
        for path in ["/docs","/auth/me","/platform/ai","/openapi.json",self.url]:
            self.assertEqual(client.get(path).status_code,404)
        params={"hub.mode":"subscribe","hub.challenge":"0123","hub.verify_token":"verify"}
        self.assertEqual(client.get(meta.WEBHOOK,params=params).text,"0123")
        self.assertEqual(client.get(meta.CALLBACK,follow_redirects=False).status_code,303)
        self.assertEqual(client.post(meta.WEBHOOK,json={}).status_code,403)

    def test_revocation(self):
        self.connect()
        with engine.begin() as db:
            db.execute(text("UPDATE channel_overrides SET enabled=false WHERE workspace_id=(SELECT workspace_id FROM applications WHERE id=:app)"),dict(app=self.app))
        self.event()
        self.assertFalse(process_one("meta"))
        self.assertEqual(self.client.get(self.url).status_code,403)
        self.api.assert_not_called()

