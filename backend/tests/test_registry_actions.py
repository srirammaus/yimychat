"""Run against a disposable PostgreSQL database. Outbound requests are mocked."""
import os
import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import httpx
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import select, text

from core.api import app
from core.actions import catalog
from core.db import engine, tenant_session
from core.inbound import enqueue
from core.models import users, connections, runs, jobs
from worker import actions
from worker.worker import process_one

ROOT = "/platform/action-registry"


def account():
    client = TestClient(app)
    result = client.post("/auth/register", json=dict(email=f"{uuid4()}@example.org",
        password=str(uuid4()), business="Registry test"))
    assert result.status_code == 204
    user = client.get("/auth/me").json()
    ws = user["workspaces"][0]
    return client, user["id"], ws["id"], ws["applications"][0]["id"]


class Registry(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, AI_MASTER_ENCRYPTION_KEY=Fernet.generate_key().decode(),
                         YIMY_ACTIONS="1", YIMY_ACTION_REGISTRY="{}")
        env.start()
        self.addCleanup(env.stop)
        self.admin, uid, _, _ = account()
        self.owner, _, self.tenant, self.aid = account()
        with engine.begin() as db:
            db.execute(users.update().where(users.c.id == uid).values(is_platform_admin=True))
        self.base = "/apps/" + self.aid
        self.spec = dict(application_id=self.aid, key="coverage_v1", name="Coverage",
            url="https://example.org/coverage", inputs=["city"], outputs={"available":"boolean"},
            readOnly=True, token="secret-for-testing")
        self.load = self.base + "/actions/enable/registered"

    def register(self, **changes):
        response = self.admin.post(ROOT, json={**self.spec, **changes})
        self.assertEqual(response.status_code, 201, response.text)
        return ROOT + "/" + response.json()["id"]

    def test_access_schema_and_scope(self):
        self.assertEqual(self.owner.get(ROOT).status_code, 403)
        self.assertEqual(self.owner.post(ROOT, json=self.spec).status_code, 403)
        for changes in (dict(url="http://example.org"), dict(key="demo_new"), dict(inputs=["x","x"]),
                        dict(outputs={"x":"bad"}), dict(tokenEnv="FAKE"), dict(url="https://localhost/api")):
            result = self.admin.post(ROOT, json={**self.spec, **changes})
            self.assertEqual(result.status_code, 422)
            self.assertNotIn(self.spec["token"], result.text)
        path = self.register()
        self.assertEqual(self.admin.post(ROOT, json=self.spec).status_code, 409)
        self.assertNotIn(self.spec["token"], self.admin.get(ROOT).text)
        self.assertEqual(self.owner.post(path+"/token", json={"token":"fake"}).status_code, 403)
        other, _, tenant, aid = account()
        self.assertEqual(other.post("/apps/"+aid+"/actions/enable/registered").json(), [])
        with tenant_session(tenant) as db:
            self.assertIsNone(db.scalar(text("SELECT id FROM business_action_registry WHERE application_id=:a"),
                                        {"a":self.aid}))
        with tenant_session(self.tenant) as db:
            self.assertFalse(db.scalar(text("""SELECT has_column_privilege(
                'business_action_registry','encrypted_token','SELECT')""")))
        with engine.connect() as db:
            stored = db.scalar(text("SELECT encrypted_token FROM business_action_registry WHERE application_id=:a"),
                               {"a":self.aid})
            self.assertNotIn(self.spec["token"], stored)
        self.assertEqual(self.owner.get(self.base+"/actions").json(), [])
        result = self.owner.post(self.load)
        self.assertEqual(result.json()[0]["key"], self.spec["key"])
        for hidden in ("example.org", self.spec["token"], "registryId", stored):
            self.assertNotIn(hidden, result.text)
        for state in (False, True):
            self.assertEqual(self.admin.post(path+"/availability", json={"enabled":state}).status_code, 200)
            self.assertEqual(self.owner.get(self.base+"/actions").json(), [])
            self.assertEqual(len(self.owner.post(self.load).json()), int(state))

    @patch("httpx.HTTPTransport.handle_request")
    def test_lookup_and_failures(self, send):
        path = self.register()
        sample = {"city":"Chennai"}
        write = self.register(key="order", readOnly=False)
        self.assertEqual(self.admin.post(write+"/test", json=sample).status_code, 409)
        self.assertEqual(self.admin.post(path+"/test", json={}).status_code, 422)
        with patch("socket.getaddrinfo", return_value=[(None,None,None,None,("127.0.0.1",443))]):
            self.assertEqual(self.admin.post(path+"/test", json=sample).status_code, 502)
        send.assert_not_called()
        with patch("core.registered_service.address", return_value="93.184.216.34"):
            for status, payload in [(302,{}), (503,{}), (200,{"available":"yes"})]:
                send.return_value = httpx.Response(status, json=payload)
                self.assertEqual(self.admin.post(path+"/test", json=sample).status_code, 502)
            send.return_value = httpx.Response(200, json={"available":False,"debug":self.spec["token"]})
            self.assertEqual(self.admin.post(path+"/test", json=sample).json(), {"verified":["available"]})
            req = send.call_args.args[0]
            self.assertEqual(req.headers["host"], "example.org")
            self.assertEqual(req.extensions["sni_hostname"], "example.org")
            self.assertEqual(req.url.host, "93.184.216.34")
            self.assertEqual(req.url.params["city"], "Chennai")

    @patch("core.registered_service.address", return_value="93.184.216.34")
    @patch("httpx.HTTPTransport.handle_request")
    def test_write_is_pinned_and_uses_json(self, send, resolve):
        self.register(readOnly=False, outputs={"reference":"string"})
        self.owner.post(self.load)
        with tenant_session(self.tenant) as db:
            spec = catalog(db, self.aid)["coverage_v1"]
        call = SimpleNamespace(application_id=self.aid, definition=spec, operation_id=uuid4(),
                               input_json={"city":"Chennai"})
        send.return_value = httpx.Response(200, json={"reference":"booking-123","extra":"hidden"})
        self.assertEqual(actions.execute(call,10), ("success",{"reference":"booking-123"},None))
        req = send.call_args.args[0]
        self.assertEqual(req.method, "POST")
        self.assertEqual(json.loads(req.content), call.input_json)
        self.assertEqual(req.headers["idempotency-key"], str(call.operation_id))
        send.return_value = httpx.Response(200, json={"reference":self.spec["token"]})
        self.assertEqual(actions.execute(call,10)[0], "technical_error")
        call.definition = dict(spec, ref="https://other.example.org/changed")
        self.assertEqual(actions.execute(call,10)[2], "configuration_changed")
        self.assertEqual(send.call_count,2)

    @patch("core.registered_service.address", return_value="93.184.216.34")
    @patch("httpx.HTTPTransport.handle_request")
    def test_preview_and_delete(self, send, resolve):
        path = self.register(readOnly=False)
        sample = {"values":{"city":"Chennai"}}
        self.assertEqual(self.admin.post(path+"/preview", json=sample).status_code, 409)
        sample["confirmWrite"] = True
        self.assertEqual(self.owner.post(path+"/preview", json=sample).status_code, 403)
        send.assert_not_called()
        send.return_value = httpx.Response(201, json={"available":True, "echo":[self.spec["token"]],
                                                    "headers":{"Authorization":"secret"}})
        response = self.admin.post(path+"/preview", json=sample)
        self.assertTrue(response.json()["passed"])
        self.assertEqual(response.json()["status"], 201)
        self.assertNotIn("secret", response.text)
        self.assertEqual(json.loads(send.call_args.args[0].content), sample["values"])
        self.owner.post(self.load)
        self.assertEqual(self.admin.post(path+"/delete").status_code, 200)
        self.assertEqual(self.owner.post(self.load).json(), [])
        self.assertEqual(self.admin.post(path+"/availability", json={"enabled":True}).status_code, 404)

    def test_published_flow_with_rotated_token(self):
        path = self.register()
        self.owner.post(self.load)
        with engine.begin() as db:
            link = db.execute(connections.insert().values(workspace_id=self.tenant, application_id=self.aid,
                provider="waha", channel="whatsapp", provider_account_id=str(uuid4().int),
                identity_status="verified", config_json={}, capabilities_json={"text":"native"},
                status="WORKING").returning(connections)).one()
        def node(key, kind, config, **edges):
            return dict(id=key, type=kind, config=config, branches=[dict(key=k,to=v) for k,v in edges.items()])
        nodes = [
            node("start","trigger",dict(connectionId=str(link.id),keywords=["check"]),match="ask"),
            node("ask","ask",dict(question="City?",saveTo="city"),valid="lookup"),
            node("lookup","action",dict(actionKey="coverage_v1",inputMap=[{"name":"city","from":"city"}],
                saveTo="coverage"),success="done",timeout="fail",technical_error="fail",business_error="fail"),
            node("done","end",{}), node("fail","end",{})]
        flow = self.owner.post(self.base+"/flows", json=dict(name="Coverage",connection_id=str(link.id),nodes=nodes))
        url = self.base + "/flows/" + flow.json()["id"]
        result = self.owner.post(url+"/publish", json={"revision":0})
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(self.admin.post(path+"/availability",json={"enabled":False}).status_code, 409)
        self.assertEqual(self.admin.post(path+"/delete").status_code, 409)
        self.register(previous=path.split("/")[-1], url="https://example.org/updated", readOnly=False)
        self.assertEqual(len(self.owner.post(self.load).json()), 2)
        self.assertEqual(self.admin.post(path+"/token",json={"token":"replacement"}).status_code, 200)
        for message in ("check","Chennai"):
            with tenant_session(self.tenant) as db:
                db.execute(jobs.update().where(jobs.c.kind=="send").values(status="done"))
                enqueue(db,link,"123",str(uuid4()),message)
            self.assertTrue(process_one("waha"))
        with patch("core.registered_service.address",return_value="93.184.216.34"), \
             patch("httpx.HTTPTransport.handle_request",return_value=httpx.Response(200,json={"available":True})) as send:
            self.assertTrue(actions.process_one())
            self.assertEqual(send.call_args.args[0].url.path, "/coverage")
            self.assertEqual(send.call_args.args[0].method, "GET")
            self.assertEqual(send.call_args.args[0].headers["authorization"],"Bearer replacement")
        self.assertTrue(process_one("waha"))
        with tenant_session(self.tenant) as db:
            run = db.execute(select(runs).where(runs.c.application_id==self.aid)).one()
            self.assertTrue(run.variables_json["coverage.available"])
            self.assertEqual(run.node_id,"done")
