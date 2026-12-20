from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, SecretStr
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from providers import instagram
from .access import current_user
from .channel_access import allowed, require_channel
from .db import tenant_session
from .identity import observe
from .models import connections, instagram_sessions as sessions


class Login(BaseModel):
    username: str
    password: SecretStr
    code: SecretStr = SecretStr("")


def lookup(conn, app_id):
    return conn.execute(select(connections).where(connections.c.application_id == app_id,
        connections.c.provider == "instagrapi", connections.c.status != "ARCHIVED")
        .with_for_update()).first()


def routes(require_app):
    router = APIRouter(prefix="/apps/{app_id}/instagrapi")

    @router.get("")
    def status(app_id: UUID, tenant=Depends(require_app)):
        with tenant_session(tenant) as conn:
            row = lookup(conn, app_id)
            return {"enabled": instagram.configured() and allowed(conn, tenant, "instagram.instagrapi"), "id": row.id if row else None,
                    "username": row.config_json.get("username") if row else None,
                    "status": row.status if row else "DISCONNECTED",
                    "last_sync": conn.scalar(select(sessions.c.last_sync_at).where(
                        sessions.c.connection_id == row.id)) if row else None}

    @router.post("/connect")
    def connect(app_id: UUID, data: Login, tenant=Depends(require_app), user=Depends(current_user)):
        with tenant_session(tenant) as conn:
            require_channel(conn, tenant, "instagram.instagrapi")
        if not instagram.configured():
            raise HTTPException(403, "Instagram pilot disabled")
        username = data.username.strip().lstrip("@")
        try:
            client, account = instagram.login(username, data.password.get_secret_value(),
                                              data.code.get_secret_value())
        except Exception:
            raise HTTPException(409, "Check your login and two-factor code. Complete any verification in Instagram before retrying.") from None
        try:
            with tenant_session(tenant) as conn:
                require_channel(conn, tenant, "instagram.instagrapi")
                row = lookup(conn, app_id)
                if row and row.provider_account_id != account:
                    raise HTTPException(409, "Reconnect the original Instagram account.")
                if not row:
                    row = conn.execute(connections.insert().values(workspace_id=tenant,
                        application_id=app_id, provider="instagrapi", channel="instagram",
                        status="STARTING", capabilities_json=instagram.PROFILE.modes,
                        config_json={"username": username}).returning(connections)).one()
                conn.execute(sessions.delete().where(sessions.c.connection_id == row.id))
                conn.execute(sessions.insert().values(connection_id=row.id, workspace_id=tenant,
                    application_id=app_id, ciphertext=instagram.seal(row, client),
                    connected_at=func.clock_timestamp()))
                conn.execute(connections.update().where(connections.c.id == row.id)
                             .values(config_json={"username": username}))
                observe(conn, row, "WORKING", account, user["id"])
                return {"id": row.id}
        except IntegrityError:
            raise HTTPException(409, "Instagram account or application already connected.") from None

    @router.post("/{cid}/disconnect")
    def disconnect(app_id: UUID, cid: UUID, tenant=Depends(require_app), user=Depends(current_user)):
        with tenant_session(tenant) as conn:
            row = lookup(conn, app_id)
            if not row or row.id != cid:
                raise HTTPException(404, "Connection unavailable")
            token = conn.scalar(sessions.delete().where(sessions.c.connection_id == cid)
                                .returning(sessions.c.ciphertext))
            observe(conn, row, "DISCONNECTED", actor=user["id"])
        try:
            revoked = bool(token and instagram.restore(row, token).logout())
        except Exception:
            revoked = False
        return {"revoked": revoked}

    return router
