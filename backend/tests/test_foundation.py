"""Run against a disposable, migrated PostgreSQL database."""
import unittest
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.exc import ProgrammingError

from core.db import tenant_session
from core.models import applications
from core.provision import provision_customer


class TenantFoundationTest(unittest.TestCase):
    def test_provision_and_isolate(self):
        issuer = f"test/{uuid4()}"
        first = provision_customer(issuer, "A", "Admin A", "Laundry A")
        second = provision_customer(issuer, "B", "Admin B", "Laundry B")
        self.assertEqual(first, provision_customer(issuer, "A", "Admin A", "Laundry A"))
        self.assertNotEqual(first, second)
        with tenant_session(second) as conn:
            self.assertEqual(conn.scalars(select(applications.c.workspace_id)).all(), [second])
        with self.assertRaises(ProgrammingError) as denied:
            with tenant_session(second) as conn:
                conn.execute(applications.insert().values(workspace_id=first, name="Forbidden"))
        self.assertEqual(denied.exception.orig.sqlstate, "42501")
