"""Tenant-local WAHA lifecycle and audited KT controls."""
import time
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select, text

from providers import containers, waha
from .db import engine
from .models import connections, platform_audit, workspaces
from .platform_admin import kt
from .identity import observe
from .models import events

router = APIRouter(prefix="/platform/sessions")


def lock(conn, tenant):
    conn.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:tenant, 1))"), {"tenant": str(tenant)})


def start(row, restart=False):
    tenant = row.workspace_id
    managed = row.endpoint_ref == f"docker:{tenant}"
    url = containers.ensure(tenant, restart) if managed else None
    if row.endpoint_ref == waha.BASE == "http://127.0.0.1:3015":
        legacy = containers.docker("ps", "-a", "--filter", "label=com.docker.compose.project=yimychat_waha",
                                   "--filter", "label=com.docker.compose.service=waha", "--format", "{{.ID}}")
        if legacy:
            containers.docker("start", legacy)
    with waha.route(tenant, row.endpoint_ref, url):
        for attempt in range(24):
            try:
                waha.call("GET", "/api/server/version")
                break
            except HTTPException:
                if attempt == 23:
                    raise
                time.sleep(1)
        if restart and not managed:
            sessions = waha.call("GET", "/api/sessions?all=true")
            if any(s["name"] == row.session_name for s in sessions):
                waha.call("POST", f"/api/sessions/{row.session_name}/restart")
                return
        waha.pair(tenant, row.id, row.session_name)


@router.get("")
def list_sessions(actor=Depends(kt)):
    with engine.begin() as conn:
        conn.execute(platform_audit.insert().values(actor_user_id=actor, resource_type="waha",
            operation="list_sessions", outcome="success"))
        return conn.execute(select(connections.c.id, connections.c.workspace_id, workspaces.c.name,
            connections.c.status, connections.c.checked_at, connections.c.session_name)
            .join(workspaces, workspaces.c.id == connections.c.workspace_id)
            .where(connections.c.provider == "waha", connections.c.status != "ARCHIVED").order_by(workspaces.c.name)).mappings().all()


@router.post("/{tenant}/{cid}/{action}")
def manage(tenant: UUID, cid: UUID, action: Literal["refresh", "restart", "disconnect", "release"],
           actor=Depends(kt)):
    with engine.begin() as conn:
        lock(conn, tenant)
        row = conn.execute(select(connections).where(connections.c.workspace_id == tenant,
            connections.c.id == cid, connections.c.provider == "waha", connections.c.status != "ARCHIVED").with_for_update()).first()
        if not row:
            raise HTTPException(404, "Unknown WhatsApp session")
        managed = row.endpoint_ref == f"docker:{tenant}"
        account = None
        state = row.status
        if action == "restart":
            from .channel_access import require_channel
            require_channel(conn, tenant, "whatsapp.waha")
            start(row, restart=True)
            state = "STARTING"
        elif action != "refresh" or state not in ("RELEASED", "DISCONNECTED"):
            if managed and not containers.inspect_container(tenant):
                state = "RELEASED"
            else:
                with waha.route(tenant, row.endpoint_ref):
                    sessions = waha.call("GET", "/api/sessions?all=true")
                    session = next((s for s in sessions if s["name"] == row.session_name), None)
                    account = waha.account_id(session) if session else None
                    state = session["status"] if session else "DISCONNECTED"
                    if action in ("disconnect", "release") and session:
                        waha.call("DELETE", f"/api/sessions/{row.session_name}")
                        state = "DISCONNECTED"
                if action == "release":
                    if managed:
                        containers.release(tenant)
                    state = "RELEASED"
        state = observe(conn, row, state, account if state == "WORKING" else None, actor).status
        conn.execute(platform_audit.insert().values(actor_user_id=actor, target_tenant_id=tenant,
            resource_id=cid, resource_type="waha", operation=action, outcome="success"))
        return {"status": state}


@router.get("/events")
def platform_events(actor=Depends(kt)):
    with engine.connect() as conn:
        return conn.execute(select(events, workspaces.c.name).join(workspaces,
            workspaces.c.id == events.c.workspace_id).order_by(events.c.created_at.desc())
            .limit(50)).mappings().all()
