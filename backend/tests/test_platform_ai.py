"""Use a disposable database. Provider requests are intercepted."""
import os
import unittest
from unittest.mock import patch
from uuid import uuid4

from cryptography.fernet import Fernet
from sqlalchemy import text
import httpx
from fastapi.testclient import TestClient

from core.api import app
from core.db import engine
from core.models import users
from ai.registry import PRESETS

BASE = "/platform/ai"


def setup_ai(case):
    client = TestClient(app)
    response = client.post("/auth/register", json={"email": f"{uuid4()}@example.org",
        "password": str(uuid4()), "business": "AI test"})
    case.assertEqual(response.status_code, 204)
    me = client.get("/auth/me").json()
    case.assertEqual(client.get(BASE).status_code, 403)
    with engine.begin() as db:
        db.execute(users.update().where(users.c.id == me["id"]).values(is_platform_admin=True))
    case.enterContext(patch.dict(os.environ, NVIDIA_API_KEY="dummy-secret", OPENAI_API_KEY="second-secret"))
    stream = case.enterContext(patch("ai.intent.httpx.stream"))
    respond(stream)
    return client, me["workspaces"][0], stream


def respond(stream, code="C1"):
    stream.return_value.__enter__.return_value = httpx.Response(200,
        request=httpx.Request("POST", "https://example.org"),
        json={"choices":[{"message":{"content":code}}],"usage":{"total_tokens":8}})


def add(client, provider="nvidia"):
    preset = PRESETS[provider]
    data = dict(alias="TEST_"+uuid4().hex.upper(), provider=provider,
                model=preset["model"] or "test-model", credential=preset["credential"])
    return client.post(BASE+"/connections", json=data).json()["id"]


def switch(client, vid):
    revision = client.get(BASE).json()["binding"]["revision"]
    return client.post(BASE+"/binding", json=dict(version_id=vid,revision=revision))


class PlatformAI(unittest.TestCase):
    def test_encrypted(self):
        client, ws, stream = setup_ai(self)
        self.enterContext(patch.dict(os.environ,AI_MASTER_ENCRYPTION_KEY=Fernet.generate_key().decode()))
        body = dict(alias="TEST_"+uuid4().hex.upper(),provider="nvidia",model="example",
                    base_url=PRESETS["nvidia"]["url"],api_key="private-test-value")
        invalid = client.post(BASE+"/connections",json=dict(body,model=None))
        self.assertEqual(invalid.status_code,422)
        self.assertNotIn(body["api_key"],invalid.text)
        vid = client.post(BASE+"/connections",json=body).json()["id"]
        with engine.connect() as db:
            encrypted = db.scalar(text("SELECT encrypted_key FROM ai_versions WHERE id=:id"),dict(id=vid))
        self.assertTrue(encrypted)
        self.assertNotIn(body["api_key"],encrypted)
        overview=client.get(BASE)
        self.assertNotIn(encrypted,overview.text)
        self.assertNotIn(body["api_key"],overview.text)
        path=BASE+"/versions/"+vid+"/test"
        self.assertEqual(client.post(path).json()["status"],"passed")
        self.assertEqual(stream.call_args.kwargs["headers"]["Authorization"],"Bearer private-test-value")
        with patch.dict(os.environ,AI_MASTER_ENCRYPTION_KEY="invalid"):
            self.assertEqual(switch(client,vid).status_code,409)
            self.assertEqual(client.post(path).json()["status"],"missing_key")
        copy=dict(body,revision=1,api_key="",model="new-model")
        self.assertEqual(client.post(BASE+"/connections",json=dict(copy,provider="compatible",
            base_url="https://vendor.example/v1")).status_code,422)
        v2=client.post(BASE+"/connections",json=copy).json()["id"]
        self.assertEqual(client.post(BASE+"/versions/"+v2+"/test").json()["status"],"passed")
        custom=dict(body,revision=2,provider="compatible",base_url="https://vendor.example/v1")
        for url in ["http://vendor.example","https://127.0.0.1","https://vendor.example/?token=a"]:
            self.assertEqual(client.post(BASE+"/connections",json=dict(custom,base_url=url)).status_code,422)
        v3=client.post(BASE+"/connections",json=custom).json()["id"]
        with patch("ai.intent.socket.getaddrinfo",return_value=[(2,1,6,"",("127.0.0.1",443))]):
            self.assertEqual(client.post(BASE+"/versions/"+v3+"/test").json()["status"],"invalid_response")
        with patch("ai.intent.socket.getaddrinfo",return_value=[(2,1,6,"",("8.8.8.8",443))]), patch("ai.intent.httpx.Client.stream") as post:
            respond(post)
            self.assertEqual(client.post(BASE+"/versions/"+v3+"/test").json()["status"],"passed")
            self.assertEqual(post.call_args.kwargs["extensions"]["sni_hostname"],"vendor.example")
        self.assertEqual(switch(client,v3).status_code,200)
        self.assertEqual(client.put(BASE+"/workspaces/"+ws["id"],json=dict(provider=custom["base_url"],
            enabled=True,daily_limit=10)).status_code,200)
        switch(client,None)

    def test_switch(self):
        client, ws, stream = setup_ai(self)
        vid = add(client)
        self.assertEqual(switch(client,vid).status_code,409)
        first = next(v for v in client.get(BASE).json()["versions"] if v["id"]==vid)
        fields = {k:first[k] for k in ("alias","provider","credential","model","revision")}
        self.assertEqual(client.post(BASE+"/connections",json=dict(fields,url="https://example.org")).status_code,422)
        self.assertEqual(client.post(BASE+"/connections",json=dict(fields,credential="DB_PASSWORD")).status_code,422)
        path = BASE+"/versions/"+vid
        os.environ["NVIDIA_API_KEY"] = ""
        self.assertEqual(client.post(path+"/test").json()["status"],"missing_key")
        stream.assert_not_called()
        os.environ["NVIDIA_API_KEY"] = "dummy-secret"
        self.assertEqual(client.post(path+"/test").json()["status"],"passed")
        self.assertEqual(switch(client,vid).status_code,200)
        self.assertEqual(client.post(BASE+"/binding",json=dict(version_id=None,revision=0)).status_code,409)
        self.assertEqual(client.post(path+"/simulate",json={"message":"Collect my laundry"}).json()["name"],"Pickup")
        respond(stream,"C99")
        self.assertEqual(client.post(path+"/simulate",json={"message":"test"}).json()["status"],"invalid_response")
        revision = client.post(BASE+"/connections",json=dict(fields,model="replacement")).json()["id"]
        self.assertEqual(client.post(BASE+"/connections",json=fields).status_code,409)
        self.assertEqual(switch(client,revision).status_code,409)
        self.assertEqual(client.get(BASE).json()["binding"]["version_id"],vid)
        other = add(client,"openai")
        respond(stream)
        client.post(BASE+"/versions/"+other+"/test")
        self.assertIn("api.openai.com", stream.call_args.args[1])
        self.assertEqual(switch(client,other).status_code,200)
        self.assertEqual(switch(client,vid).status_code,200)
        os.environ["NVIDIA_API_KEY"] = "rotated"
        self.assertEqual(switch(client,vid).status_code,409)
        self.assertEqual(switch(client,None).status_code,200)
        overview = client.get(BASE)
        self.assertNotIn("fingerprint",overview.text)
        self.assertNotIn("dummy-secret",overview.text)
        self.assertIsNone(overview.json()["binding"]["version_id"])
