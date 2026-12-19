"""Provision a customer, tenant, admin membership and first app in one transaction."""
import argparse

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from .db import engine
from .models import applications, memberships, users, workspaces


def provision_customer(issuer, subject, display_name, business_name):
    with engine.begin() as conn:
        return provision_in_transaction(conn, issuer, subject, display_name, business_name)


def provision_in_transaction(conn, issuer, subject, display_name, business_name):
    identity = insert(users).values(issuer=issuer, subject=subject, display_name=display_name)
    user_id = conn.execute(identity.on_conflict_do_update(
        index_elements=["issuer", "subject"], set_={"display_name": identity.excluded.display_name}
    ).returning(users.c.id)).scalar_one()
    tenant_id = conn.execute(select(workspaces.c.id).where(
        workspaces.c.provisioned_for_user_id == user_id)).scalar_one_or_none()
    if tenant_id is None:
        tenant_id = conn.execute(workspaces.insert().values(
            name=business_name, provisioned_for_user_id=user_id).returning(workspaces.c.id)).scalar_one()
        conn.execute(memberships.insert().values(workspace_id=tenant_id, user_id=user_id, role="admin"))
        conn.execute(applications.insert().values(workspace_id=tenant_id, name=business_name))
    return tenant_id


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("issuer", "subject", "display_name", "business_name"):
        parser.add_argument(arg)
    print(provision_customer(**vars(parser.parse_args())))

