from uuid import UUID, uuid4
import secrets

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from datetime import timedelta
from sqlalchemy import select, func
from .inbound import enqueue
from .channel_access import require_channel
from .session_admin import lock, start

from providers import waha
from providers.registry import capabilities
from .db import tenant_session
from .access import current_user
from .identity import observe, record, cancel_actions
from .models import events
from fastapi.responses import JSONResponse
from .models import connections


class Decision(BaseModel):
    action: str
    account: str


class TestMessage(BaseModel):
    phone: str = Field(pattern=r"^[1-9][0-9]{6,14}$")


def routes(require_app):
    router = APIRouter()

    @router.post("/apps/{app_id}/waha/pair")
    def pair(app_id: UUID, tenant=Depends(require_app)):
        with tenant_session(tenant) as conn:
            require_channel(conn, tenant, "whatsapp.waha")
            lock(conn, tenant)
            row = conn.execute(select(connections).where(connections.c.provider == "waha",
                connections.c.workspace_id == tenant, connections.c.status != "ARCHIVED")).first()
            if row and row.application_id != app_id:
                raise HTTPException(409, "WhatsApp is assigned to another application in this workspace.")
            if not row:
                row = conn.execute(connections.insert().values(workspace_id=tenant,
                    application_id=app_id, provider="waha", channel="whatsapp", endpoint_ref=f"docker:{tenant}",
                    session_name="default", status="STARTING", config_json={},
                    capabilities_json=waha.PROFILE.modes).returning(connections)).one()
        with tenant_session(tenant) as conn:
            lock(conn, tenant)
            row = lookup(conn, app_id, row.id)
            start(row)
            observe(conn, row, "STARTING")
            return {"id": row.id}
    def lookup(conn, app_id, cid, disconnecting=False):
        row = conn.execute(select(connections).where(connections.c.application_id == app_id,
            connections.c.id == cid, connections.c.provider == "waha", connections.c.status != "ARCHIVED").with_for_update()).first()
        if not row:
            raise HTTPException(404, "Connection unavailable")
        if not disconnecting:
            require_channel(conn, row.workspace_id, "whatsapp.waha")
        return row

    @router.get("/apps/{app_id}/waha/{cid}")
    def check(app_id: UUID, cid: UUID, cached: bool = False, tenant=Depends(require_app)):
        with tenant_session(tenant) as conn:
            row = lookup(conn, app_id, cid)
            qr = None
            # Share recent healthy status across tabs. Pairing and identity checks stay live.
            fresh = (cached and row.status == "WORKING" and row.checked_at and
                     row.checked_at > conn.scalar(select(func.clock_timestamp())) - timedelta(seconds=30))
            if not fresh and row.status not in ("DISCONNECTED", "RELEASED"):
                with waha.route(tenant, row.endpoint_ref):
                    state, account = waha.inspect_session(row.session_name)
                    row = observe(conn, row, state, account)
                    if state == "SCAN_QR_CODE":
                        qr = waha.call("GET", f"/api/{row.session_name}/auth/qr")
            return {"status": row.status, "qr": qr, "original": row.display_phone,
                    "detected": row.detected_account_id, "capabilities": row.capabilities_json,
                    **capabilities(row)}

    @router.post("/apps/{app_id}/waha/{cid}/recover")
    def recover(app_id: UUID, cid: UUID, tenant=Depends(require_app)):
        with tenant_session(tenant) as conn:
            lock(conn, tenant)
            row = lookup(conn, app_id, cid)
            # A stale browser tab must never undo an explicit disconnect.
            if row.status not in ("FAILED", "STOPPED"):
                return {"status": row.status}
            with waha.route(tenant, row.endpoint_ref):
                state, account = waha.inspect_session(row.session_name)
                if state in ("FAILED", "STOPPED"):
                    waha.pair(tenant, cid, row.session_name)
                    state, account = "STARTING", None
                return {"status": observe(conn, row, state, account).status}

    @router.post("/apps/{app_id}/waha/{cid}/disconnect")
    def disconnect(app_id: UUID, cid: UUID, tenant=Depends(require_app), user=Depends(current_user)):
        with tenant_session(tenant) as conn:
            lock(conn, tenant)
            row = lookup(conn, app_id, cid, disconnecting=True)
            if row.status in ("DISCONNECTED", "RELEASED"):
                return {"status": row.status}
            with waha.route(tenant, row.endpoint_ref):
                sessions = waha.call("GET", "/api/sessions?all=true")
                if any(item["name"] == row.session_name for item in sessions):
                    waha.call("DELETE", f"/api/sessions/{row.session_name}")
            return {"status": observe(conn, row, "DISCONNECTED", actor=user["id"]).status}

    @router.get("/apps/{app_id}/events")
    def history(app_id: UUID, tenant=Depends(require_app)):
        with tenant_session(tenant) as conn:
            return conn.execute(select(events).join(connections, connections.c.id == events.c.connection_id)
                .where(connections.c.application_id == app_id).order_by(events.c.created_at.desc())
                .limit(30)).mappings().all()

    @router.post("/apps/{app_id}/waha/{cid}/identity")
    def decide(app_id: UUID, cid: UUID, data: Decision, tenant=Depends(require_app), user=Depends(current_user)):
        with tenant_session(tenant) as conn:
            lock(conn, tenant)
            row = lookup(conn, app_id, cid)
            with waha.route(tenant, row.endpoint_ref):
                state, account = waha.inspect_session(row.session_name)
                if state != "WORKING" or not account or account != data.account or account != row.detected_account_id:
                    raise HTTPException(409, "Account changed. Refresh and try again.")
                if data.action == "confirm" and row.status == "VERIFY":
                    observe(conn, row, state, account, user["id"], confirm=True)
                    return {"id": cid}
                if row.status not in ("VERIFY", "MISMATCH"):
                    raise HTTPException(409, "Refresh the session first.")
                if data.action == "reconnect":
                    waha.call("DELETE", f"/api/sessions/{row.session_name}")
                    observe(conn, row, "DISCONNECTED", actor=user["id"])
                    return {"id": cid}
                if data.action != "replace":
                    raise HTTPException(409, "Use a new connection for a different number.")
                new_id = uuid4()
                conn.execute(connections.update().where(connections.c.id == cid)
                    .values(status="ARCHIVED", endpoint_ref=f"archive:{cid}"))
                cancel_actions(conn, row.id)
                record(conn, row, "ARCHIVED", user["id"])
                new = conn.execute(connections.insert().values(id=new_id, workspace_id=tenant,
                    application_id=app_id, channel=row.channel, provider=row.provider, endpoint_ref=row.endpoint_ref,
                    session_name=row.session_name, status="STARTING", config_json=row.config_json,
                    capabilities_json=row.capabilities_json).returning(connections)).one()
                waha.call("PUT", f"/api/sessions/{row.session_name}",
                    {"config":{"webhooks":[waha.webhook(tenant, new_id)]}})
                observe(conn, new, state, account, user["id"])
                return {"id": new_id}

    @router.post("/apps/{app_id}/waha/{cid}/test")
    def send(app_id: UUID, cid: UUID, data: TestMessage, tenant=Depends(require_app)):
        with tenant_session(tenant) as conn:
            row = lookup(conn, app_id, cid)
            if row.status in ("DISCONNECTED", "RELEASED"):
                raise HTTPException(409, "Reconnect WhatsApp first.")
            with waha.route(tenant, row.endpoint_ref):
                row = observe(conn, row, *waha.inspect_session(row.session_name))
                if row.status != "WORKING":
                    return JSONResponse({"detail":"Verify the connected number first."}, status_code=409)
                waha.call("POST", "/api/sendText", {"session": row.session_name,
                    "chatId": data.phone + "@c.us", "text": "YimyChat connection test"})
            return {"accepted": True}

    @router.post("/webhooks/waha/{tenant}/{cid}")
    def receive(tenant: UUID, cid: UUID, event: dict, x_yimy_token: str = Header(default="")):
        if not secrets.compare_digest(x_yimy_token.encode(), waha.secret(tenant, cid).encode()):
            raise HTTPException(401, "Invalid webhook")
        payload = event.get("payload") or {}
        if event.get("event") != "message" or payload.get("fromMe"):
            return {"ignored": True}
        sender, mid = payload.get("from"), payload.get("id")
        if not sender or not mid or not isinstance(payload.get("body"), str):
            return {"ignored": True}
        with tenant_session(tenant) as conn:
            row = conn.execute(select(connections).where(connections.c.id == cid,
                connections.c.provider == "waha", connections.c.session_name == event.get("session")).with_for_update()).first()
            require_channel(conn, tenant, "whatsapp.waha")
            if not row or row.status in ("DISCONNECTED", "RELEASED", "ARCHIVED"):
                raise HTTPException(403, "Invalid session")
            with waha.route(tenant, row.endpoint_ref):
                row = observe(conn, row, *waha.inspect_session(row.session_name))
            if row.status != "WORKING" or waha.account_id(event) != row.provider_account_id:
                return JSONResponse({"detail":"Unverified sender account"}, status_code=409)
            enqueue(conn, row, sender, mid, payload["body"])
            return {"accepted": True}

    return router






