import unittest
from datetime import timedelta
from unittest.mock import patch
from sqlalchemy import func
from worker import monitor
from worker.heartbeat import MAIN, INSTAGRAM, beat, engine, heartbeat


class MonitorTest(unittest.TestCase):
    @patch.dict("os.environ", INSTAGRAM_SESSION_KEY="pilot", SMTP_HOST="test", KT_ALERT_EMAIL="kt@example.org")
    @patch("worker.monitor.email")
    def test_independent_heartbeats(self, email):
        beat(MAIN)
        beat(INSTAGRAM)
        self.assertEqual(monitor.check(), set())
        with engine.begin() as conn:
            conn.execute(heartbeat.update().where(heartbeat.c.id == INSTAGRAM)
                         .values(last_seen=func.now() - timedelta(minutes=4)))
        state = monitor.notify(set())
        self.assertEqual(state, {"Instagram worker"})
        monitor.notify(state)
        email.assert_called_once_with("kt@example.org", "Instagram worker heartbeat missing")
        with patch.dict("os.environ", INSTAGRAM_SESSION_KEY=""):
            self.assertEqual(monitor.check(), set())
        beat(INSTAGRAM)
        self.assertEqual(monitor.notify(state), set())
        email.assert_called_with("kt@example.org", "Instagram worker recovered")
        with engine.begin() as conn:
            conn.execute(heartbeat.delete().where(heartbeat.c.id == MAIN))
        self.assertEqual(monitor.check(), {"Main worker"})
        beat(MAIN)
