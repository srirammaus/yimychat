from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from typing import Literal
from sqlalchemy import select

from .access import current_user
from .db import engine
from .models import platform_audit, users, workspaces
from .provision import provision_in_transaction

router = APIRouter(prefix="/platform")


def kt(user=Depends(current_user)):
    if not user["is_platform_admin"]:
        raise HTTPException(403, "KT administration required")
    return user["id"]


def audit(conn, actor, tenant, operation):
    conn.execute(platform_audit.insert().values(actor_user_id=actor, target_tenant_id=tenant,
        resource_id=tenant, resource_type="workspace", operation=operation, outcome="success"))


class Customer(BaseModel):
    issuer: str = Field(min_length=1)
    subject: str = Field(min_length=1)
    display_name: str = Field(min_length=1)
    business_name: str = Field(min_length=1)


class TenantStatus(BaseModel):
    status: Literal["active", "disabled"]


@router.get("/tenants")
def list_tenants(actor=Depends(kt)):
    with engine.begin() as conn:
        audit(conn, actor, None, "list_tenants")
        return conn.execute(select(workspaces.c.id, workspaces.c.name,
            workspaces.c.status).order_by(workspaces.c.name)).mappings().all()


@router.post("/tenants")
def provision(data: Customer, actor=Depends(kt)):
    with engine.begin() as conn:
        tenant = provision_in_transaction(conn, **data.model_dump())
        audit(conn, actor, tenant, "provision_tenant")
        return {"tenant_id": tenant}


@router.patch("/tenants/{tenant}")
def set_status(tenant: UUID, data: TenantStatus, actor=Depends(kt)):
    with engine.begin() as conn:
        changed = conn.execute(workspaces.update().where(workspaces.c.id == tenant)
            .values(status=data.status)).rowcount
        if not changed:
            raise HTTPException(404, "Workspace unavailable")
        audit(conn, actor, tenant, "set_status_" + data.status)
        return {"tenant_id": tenant, "status": data.status}


@router.get("/users")
def list_users(actor=Depends(kt)):
    with engine.begin() as conn:
        audit(conn, actor, None, "list_users")
        return conn.execute(select(users.c.id, users.c.display_name, users.c.status,
            users.c.is_platform_admin).order_by(users.c.display_name)).mappings().all()


@router.patch("/users/{user_id}")
def update_user_status(user_id: UUID, data: TenantStatus, actor=Depends(kt)):
    from .session_model import sessions
    with engine.begin() as conn:
        if actor == user_id and data.status == "disabled":
            raise HTTPException(409, "Cannot disable the current administrator")
        if not conn.execute(users.update().where(users.c.id == user_id).values(status=data.status)).rowcount:
            raise HTTPException(404, "User unavailable")
        if data.status == "disabled":
            conn.execute(sessions.delete().where(sessions.c.user_id == user_id))
        conn.execute(platform_audit.insert().values(actor_user_id=actor, target_user_id=user_id,
            resource_id=user_id, resource_type="user", operation="set_status_" + data.status, outcome="success"))
    return {"user_id": user_id, "status": data.status}


@router.delete("/tenants/{tenant}", status_code=204)
def delete_tenant(tenant: UUID, actor=Depends(kt)):
    from .models import (action_groups, action_calls, applications, business_actions, connections, conversations,
        delivery_attempts, flows, flow_versions, jobs, memberships, messages, runs)

    with engine.begin() as conn:
        row = conn.execute(select(workspaces).where(workspaces.c.id == tenant)
            .with_for_update()).mappings().first()
        if row is None:
            raise HTTPException(404, "Workspace unavailable")
        if row["status"] != "disabled" or row["storage_route"] != "shared":
            raise HTTPException(409, "Disable the shared workspace before deletion")
        if conn.scalar(select(connections.c.id).where(connections.c.workspace_id == tenant).limit(1)):
            raise HTTPException(409, "Disconnect and remove provider connections before deletion")
        conn.execute(flows.update().where(flows.c.workspace_id == tenant).values(published_version_id=None))
        for table in (jobs, delivery_attempts, messages, action_calls, action_groups, runs, conversations,
                      flow_versions, flows, business_actions, applications, memberships):
            conn.execute(table.delete().where(table.c.workspace_id == tenant))
        conn.execute(workspaces.delete().where(workspaces.c.id == tenant))
        audit(conn, actor, tenant, "delete_tenant")


@router.delete("/users/{user_id}", status_code=204)
def delete_user(user_id: UUID, actor=Depends(kt)):
    from .models import memberships
    with engine.begin() as conn:
        if actor == user_id:
            raise HTTPException(409, "Cannot delete the current administrator")
        if conn.scalar(select(workspaces.c.id).where(workspaces.c.provisioned_for_user_id == user_id)):
            raise HTTPException(409, "Transfer or delete the owned tenant first")
        conn.execute(memberships.delete().where(memberships.c.user_id == user_id))
        if not conn.execute(users.delete().where(users.c.id == user_id)).rowcount:
            raise HTTPException(404, "User unavailable")
        conn.execute(platform_audit.insert().values(actor_user_id=actor, target_user_id=user_id,
            resource_id=user_id, resource_type="user", operation="delete_user", outcome="success"))
