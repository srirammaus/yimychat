import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

from sqlalchemy import select

from core import seed_automations as seeds
from core.db import engine
from core.models import connections, flows
from core.provision import provision_customer
from worker.engine.runtime import advance, select_trigger


class DemoTests(unittest.TestCase):
    def test_paths(self):
        now = datetime.now(timezone.utc)
        for channel in seeds.CHANNELS:
            data = seeds.example(channel, uuid4())
            graph = {"nodes": data.nodes}
            version = SimpleNamespace(graph=graph, id=uuid4())
            keyword = data.nodes[0]["config"]["keywords"][0]
            self.assertIsNone(select_trigger([version], "hi")[0])
            _, start = select_trigger([version], keyword.upper())
            state, output = advance(graph, start, {}, now)
            self.assertEqual([kind for kind, _ in output], ["message", "choices"])

            def answer(previous, text):
                return advance(graph, previous["node_id"], previous["variables_json"], now,
                               resume=True, reply=text, choices=previous["expected_choices_json"])

            self.assertEqual(answer(state, "1")[0]["node_id"], "priced")
            self.assertEqual(answer(state, "3")[0]["status"], "completed")
            self.assertEqual(answer(state, None)[0]["status"], "completed")
            city, _ = answer(state, "2")
            self.assertEqual(answer(city, None)[0]["node_id"], "expired")
            self.assertIn("Pune", answer(city, "Pune")[1][0][1])
            detail, _ = answer(city, "chennai")
            self.assertEqual(answer(detail, "x")[0]["node_id"], "detail")
            self.assertEqual(answer(detail, None)[0]["node_id"], "abandoned")
            value = "Happy birthday" if channel == "instagram" else str(now.date() + timedelta(days=1))
            review, _ = answer(detail, value)
            self.assertEqual(answer(review, "2")[0]["node_id"], "cancel")
            self.assertEqual(answer(review, None)[0]["node_id"], "cancel")
            wait, _ = answer(review, "1")
            self.assertEqual(wait["waiting_until"], now + timedelta(minutes=1))
            done, output = answer(wait, None)
            self.assertEqual(done["status"], "completed")
            self.assertIn(value, output[0][1])

    def test_readiness_and_repeat_runs(self):
        email = f"{uuid4()}@example.org"
        provision_customer("password", email, "Demo", "Demo")
        with patch.object(seeds, "EMAIL", email):
            tenant, aid, _ = seeds.target(None)
            with self.assertRaises(SystemExit):
                seeds.target(uuid4())
        for channel, provider in seeds.CHANNELS.items():
            self.assertIn("no configured", seeds.seed(tenant, aid, channel))
            account = str(uuid4().int)
            with engine.begin() as db:
                cid = db.scalar(connections.insert().values(workspace_id=tenant, application_id=aid,
                    channel=channel, provider=provider, session_name="default", config_json={},
                    capabilities_json={"text":"native", "choices":"fallback"}, status="DISCONNECTED",
                    provider_account_id=account, detected_account_id=account, identity_status="verified")
                    .returning(connections.c.id))
            with (patch.dict("os.environ", WAHA_API_KEY="test", WAHA_WEBHOOK_SECRET="test"),
                  patch.object(seeds.instagram, "prepare") as ig,
                  patch.object(seeds.waha, "identity") as wa):
                self.assertIn("DISCONNECTED", seeds.seed(tenant, aid, channel))
                ig.assert_not_called()
                wa.assert_not_called()
                with engine.begin() as db:
                    db.execute(connections.update().where(connections.c.id == cid).values(status="WORKING"))
                ig.return_value = (None, "WORKING", "wrong")
                wa.return_value = ("WORKING", "wrong")
                self.assertIn("SKIP", seeds.seed(tenant, aid, channel))
                ig.return_value = (object(), "WORKING", account)
                wa.return_value = ("WORKING", account)
                self.assertIn("ready", seeds.seed(tenant, aid, channel, True))
                self.assertIn("CREATED", seeds.seed(tenant, aid, channel))
                with engine.begin() as db:
                    db.execute(flows.update().where(flows.c.connection_id == cid).values(name="Custom name"))
                self.assertIn("unchanged", seeds.seed(tenant, aid, channel))
                with engine.connect() as db:
                    row = db.execute(select(flows).where(flows.c.connection_id == cid)).one()
                    self.assertEqual(row.name, "Custom name")
                    self.assertIsNone(row.published_version_id)
