import unittest
from types import SimpleNamespace
from unittest.mock import patch

from providers.base import Profile
from providers.registry import capabilities, PROVIDERS


class CapabilityTest(unittest.TestCase):
    def test_provider_and_connection_limits(self):
        row = SimpleNamespace(channel="whatsapp", provider="waha", status="WORKING",
                              capabilities_json={"text":"native", "choices":"native"})
        self.assertNotIn("choices", capabilities(row)["steps"])
        row.capabilities_json["choices"] = "fallback"
        self.assertIn("choices", capabilities(row)["steps"])
        row.provider = "sample"
        self.assertEqual(capabilities(row)["steps"], [])
        adapter = SimpleNamespace(PROFILE=Profile("chat", "READY", {"text":"native"}))
        with patch.dict(PROVIDERS, sample=adapter):
            self.assertEqual(capabilities(row)["steps"], [])
            row.channel = "chat"
            row.status = "READY"
            result = capabilities(row)
            self.assertTrue(result["connected"])
            self.assertIn("message", result["steps"])
            self.assertNotIn("choices", result["steps"])
