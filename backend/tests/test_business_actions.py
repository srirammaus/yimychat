import json
import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import httpx
from fastapi.testclient import TestClient

from core.api import app
from core.actions import registry
from worker.engine.actions import execute


class BusinessActions(unittest.TestCase):
    def register(self):
        client = TestClient(app)
        client.post("/auth/register", json=dict(email=f"{uuid4()}@example.org",
                    password=str(uuid4()), business="Test actions"))
        aid = client.get("/auth/me").json()["workspaces"][0]["applications"][0]["id"]
        return client, aid

    def test_reversible_demo_and_registered_controls(self):
        client, aid = self.register()
        other, _ = self.register()
        url = f"/apps/{aid}/actions"
        spec = dict(name="Lookup", url="https://example.org/lookup", tokenEnv="YIMY_TOKEN_TEST",
                    inputs=["city"], outputs={"answer":"string"}, readOnly=True, idempotent=True)
        with patch.dict(os.environ, YIMY_ACTION_REGISTRY=json.dumps({aid:{"lookup":spec}}),
                        YIMY_TOKEN_TEST="fake"):
            self.assertEqual(len(client.post(url+"/enable/fixtures").json()), 5)
            self.assertEqual(len(client.post(url+"/enable/registered").json()), 6)
            self.assertEqual(other.post(url+"/disable/fixtures").status_code, 404)
            self.assertEqual(client.post(url+"/disable/registered?key=demo_crm").status_code, 404)
            items = client.post(url+"/disable/fixtures").json()
            self.assertEqual([item["key"] for item in items], ["lookup"])
            self.assertEqual(client.post(url+"/disable/registered?key=lookup").json(), [])
            self.assertEqual(len(client.post(url+"/enable/registered").json()), 1)
            self.assertEqual(len(client.post(url+"/enable/fixtures").json()), 6)

    def test_tenant_isolation_and_no_secrets(self):
        a, aid = self.register()
        b, bid = self.register()
        spec = dict(name="Lookup", url="https://example.org/lookup", tokenEnv="YIMY_TOKEN_TEST",
                    inputs=["city"], outputs={"answer":"string"}, readOnly=True, idempotent=True)
        with patch.dict(os.environ, YIMY_ACTION_REGISTRY=json.dumps({aid:{"lookup":spec}}),
                        YIMY_TOKEN_TEST="sensitive-test"):
            url = f"/apps/{aid}/actions"
            self.assertEqual(b.post(url+"/enable/registered").status_code, 404)
            self.assertEqual(len(a.post(url+"/enable/registered").json()), 1)
            self.assertEqual(b.get(f"/apps/{bid}/actions").json(), [])
            self.assertEqual(b.get(url).status_code, 404)
            for secret in ("sensitive-test", "YIMY_TOKEN_TEST", "example.org"):
                self.assertNotIn(secret, a.get(url).text)
            call = SimpleNamespace(definition=registry(aid)["lookup"], operation_id=uuid4(),
                                   input_json={"city":"Chennai"})
            with patch("worker.engine.actions.httpx.stream") as stream:
                stream.return_value.__enter__.return_value = httpx.Response(200,
                    request=httpx.Request("GET",spec["url"]),json={"answer":"Yes","private":"secret"})
                self.assertEqual(execute(call,10),("success",{"answer":"Yes"},None))
                self.assertFalse(stream.call_args.kwargs["follow_redirects"])
                stream.return_value.__enter__.return_value = httpx.Response(429,headers={"Retry-After":"8"})
                self.assertEqual(execute(call,10),("retry",{},8))
                call.input_json["city"]=None
                self.assertEqual(execute(call,10)[0],"business_error")
                self.assertEqual(stream.call_count,2)
            with patch.dict(os.environ,YIMY_ACTIONS="0"):
                self.assertEqual(a.get(url).json(),[])

