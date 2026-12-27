"""Core HTTP entry point. Run with uvicorn core.api:app from backend."""
import os
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy import select

from .access import COOKIE, LIFETIME, authorized_workspaces, current_user, digest
from .passwords import Credentials, Registration, authenticate
from .db import engine, tenant_session
from .channel_access import policies, visible, routes as access_routes
from .models import applications, connections, flows, memberships, workspaces
from .platform_admin import router
from .session_model import sessions

app = FastAPI(title="YimyChat Core")
app.include_router(router)
origin = os.getenv("PUBLIC_ORIGIN", "http://localhost:8000").rstrip("/")
frontend = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173").rstrip("/")
secure = origin.startswith("https://")
@app.middleware("http")
async def check_origin(request: Request, call_next):
    if request.method in {"POST", "PATCH", "DELETE", "PUT"} and request.headers.get("origin") not in (None, origin, frontend):
        return Response(status_code=403)
    response = await call_next(request)
    if request.url.path in ("/webhooks/instagram", "/oauth/instagram/callback"):
        # Avoid logging verification tokens and authorization codes in Uvicorn.
        request.scope["query_string"] = b""
    response.headers["Cache-Control"] = "no-store"
    return response


def sign_in(data, request):
    with engine.begin() as conn:
        session = authenticate(conn, data)
        conn.execute(sessions.delete().where(sessions.c.token_hash == digest(request.cookies.get(COOKIE, ""))))
    response = Response(status_code=204)
    response.set_cookie(COOKIE, session, httponly=True, secure=secure, samesite="lax", max_age=LIFETIME)
    return response


@app.post("/auth/login")
def login(data: Credentials, request: Request):
    return sign_in(data, request)


@app.post("/auth/register")
def register(data: Registration, request: Request):
    return sign_in(data, request)

@app.post("/auth/logout", status_code=204)
def logout(request: Request):
    with engine.begin() as conn:
        conn.execute(sessions.delete().where(sessions.c.token_hash == digest(request.cookies.get(COOKIE, ""))))
    response = Response(status_code=204)
    response.delete_cookie(COOKIE)
    return response


@app.get("/auth/me")
def me(user=Depends(current_user)):
    return {"id": user["id"], "display_name": user["display_name"],
        "is_platform_admin": user["is_platform_admin"], "workspaces": authorized_workspaces(user["id"])}


def require_app(app_id: UUID, user=Depends(current_user)):
    with engine.connect() as conn:
        tenant = conn.scalar(select(applications.c.workspace_id).join(
            memberships, memberships.c.workspace_id == applications.c.workspace_id
        ).join(workspaces, workspaces.c.id == applications.c.workspace_id).where(
            applications.c.id == app_id, memberships.c.user_id == user["id"],
            memberships.c.active, memberships.c.role == "admin", workspaces.c.status == "active"))
    if tenant is None:
        raise HTTPException(404, "Application unavailable")
    return tenant


@app.get("/apps/{app_id}/workspace")
def workspace(app_id: UUID, tenant=Depends(require_app)):
    with tenant_session(tenant) as conn:
        access = dict(conn.execute(policies(tenant)).all())
        application = conn.execute(select(applications).where(applications.c.id == app_id)).mappings().one()
        channels = conn.execute(select(connections.c.id, connections.c.channel, connections.c.provider,
            connections.c.status, connections.c.capabilities_json).where(connections.c.application_id == app_id, connections.c.status != "ARCHIVED")).mappings().all()
        ai_intent = ai_available(conn)
        actions = public_actions(conn, app_id)
        summaries = conn.execute(select(flows).where(flows.c.application_id == app_id)).mappings().all()
    return {"tenant_id": tenant, "application": application, "connections": [visible(c, access) for c in channels], "flows": summaries, "actions": actions, "ai_intent": ai_intent}


@app.get("/apps/{app_id}/connections/{connection_id}/capabilities")
@app.get("/apps/{app_id}/connections/{connection_id}")
def connection(app_id: UUID, connection_id: UUID, tenant=Depends(require_app)):
    with tenant_session(tenant) as conn:
        access = dict(conn.execute(policies(tenant)).all())
        record = conn.execute(select(connections.c.id, connections.c.channel, connections.c.provider, connections.c.status,
            connections.c.capabilities_json).where(connections.c.application_id == app_id,
            connections.c.id == connection_id)).mappings().first()
    if record is None:
        raise HTTPException(404, "Connection unavailable")
    return visible(record, access)





from .platform_ai import router as ai_router, available as ai_available
app.include_router(ai_router)
from .platform_actions import router as registry_router
app.include_router(registry_router)
from .actions import routes as action_routes, public as public_actions
app.include_router(action_routes(require_app))
from .inbox import routes as inbox_routes
app.include_router(inbox_routes(require_app))
from .connections import routes
app.include_router(routes(require_app))
app.include_router(access_routes(require_app))
from .meta_instagram import routes as official_routes
app.include_router(official_routes(require_app))
from .instagram_connections import routes as instagram_routes
app.include_router(instagram_routes(require_app))

from .flows import routes as flow_routes
app.include_router(flow_routes(require_app))

from .session_admin import router as session_router
app.include_router(session_router)



