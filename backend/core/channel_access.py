"""Resolve permissions by channel and provider. Missing policies deny access."""
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, StrictBool
from sqlalchemy import and_, func, select
from sqlalchemy.dialects.postgresql import insert
from .db import engine, tenant_session
from .platform_admin import kt
from .models import (channel_defaults as defaults, channel_overrides as overrides,
                     connections, platform_audit, workspaces)
from providers.registry import describe


def policies(tenant):
    return select(defaults.c.key, func.coalesce(overrides.c.enabled, defaults.c.enabled).label("enabled")).select_from(
        defaults.outerjoin(overrides, and_(overrides.c.key == defaults.c.key, overrides.c.workspace_id == tenant)))


def allowed(conn, tenant, key):
    result = conn.execute(policies(tenant).where(defaults.c.key == key)).first()
    return bool(result and result.enabled)


def permitted_connection():
    c = connections.c
    return policies(c.workspace_id).where(defaults.c.key == c.channel + "." + c.provider,
        func.coalesce(overrides.c.enabled, defaults.c.enabled)).correlate(connections).exists()


def require_channel(conn, tenant, key):
    if not allowed(conn, tenant, key):
        raise HTTPException(403, "Channel disabled by the platform administrator.")


def visible(row, access):
    if access.get(f"{row.channel}.{row.provider}"):
        return describe(row)
    return dict(row, status="DISABLED", connected=False, steps=[], choices="unavailable", content={})


class Change(BaseModel):
    workspace_id: UUID | None = None
    enabled: StrictBool | None


def routes(require_app):
    router = APIRouter()

    @router.get("/apps/{app_id}/channel-access")
    def access(app_id: UUID, tenant=Depends(require_app)):
        with tenant_session(tenant) as conn:
            return dict(conn.execute(policies(tenant)).all())

    @router.get("/platform/channels")
    def settings(actor=Depends(kt)):
        with engine.connect() as conn:
            return {"defaults": dict(conn.execute(select(defaults)).all()),
                    "overrides": conn.execute(select(overrides)).mappings().all(),
                    "tenants": conn.execute(select(workspaces.c.id, workspaces.c.name)
                                            .order_by(workspaces.c.name)).mappings().all()}

    @router.put("/platform/channels/{key}", status_code=204)
    def change(key: str, data: Change, actor=Depends(kt)):
        tenant, value = data.workspace_id, data.enabled
        with engine.begin() as conn:
            if not conn.scalar(select(defaults.c.key).where(defaults.c.key == key).with_for_update()):
                raise HTTPException(404, "Unknown channel")
            if tenant is None:
                if value is None:
                    raise HTTPException(422, "Choose a global default.")
                conn.execute(defaults.update().where(defaults.c.key == key).values(enabled=value))
            elif not conn.scalar(select(workspaces.c.id).where(workspaces.c.id == tenant)):
                raise HTTPException(404, "Workspace unavailable")
            elif value is None:
                conn.execute(overrides.delete().where(overrides.c.workspace_id == tenant, overrides.c.key == key))
            else:
                conn.execute(insert(overrides).values(workspace_id=tenant, key=key, enabled=value)
                    .on_conflict_do_update(index_elements=["workspace_id", "key"], set_={"enabled": value}))
            action = "inherit" if value is None else "enable" if value else "disable"
            conn.execute(platform_audit.insert().values(actor_user_id=actor, target_tenant_id=tenant,
                resource_type="channel", operation=f"{action}:{key}", outcome="success"))

    return router
