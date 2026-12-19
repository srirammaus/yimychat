from datetime import datetime, timedelta, timezone
from hashlib import sha256
import secrets

from fastapi import HTTPException, Request
from sqlalchemy import func, select

from .db import engine
from .models import applications, memberships, users, workspaces
from .session_model import sessions

COOKIE = "yimy_session"
LIFETIME = 8 * 3600


def digest(token):
    return sha256(token.encode()).hexdigest()


def create_session(conn, issuer, subject):
    user_id = conn.scalar(select(users.c.id).where(users.c.issuer == issuer,
        users.c.subject == subject, users.c.status == "active"))
    if user_id is None:
        raise HTTPException(403, "Account has not been provisioned or is disabled")
    token = secrets.token_urlsafe(32)
    conn.execute(sessions.delete().where(sessions.c.expires_at <= func.now()))
    conn.execute(sessions.insert().values(token_hash=digest(token), user_id=user_id,
        expires_at=datetime.now(timezone.utc) + timedelta(seconds=LIFETIME)))
    return token


def current_user(request: Request):
    token = request.cookies.get(COOKIE, "")
    with engine.connect() as conn:
        user = conn.execute(select(users).join(sessions).where(
            sessions.c.token_hash == digest(token), sessions.c.expires_at > func.now(),
            users.c.status == "active")).mappings().first()
    if user is None:
        raise HTTPException(401, "Sign in required")
    return user


def authorized_workspaces(user_id):
    with engine.connect() as conn:
        rows = conn.execute(select(workspaces.c.id, workspaces.c.name, applications.c.id.label("app_id"), applications.c.name.label("app_name")).join(
            memberships, memberships.c.workspace_id == workspaces.c.id).outerjoin(applications, applications.c.workspace_id == workspaces.c.id).where(
            memberships.c.user_id == user_id, memberships.c.active,
            memberships.c.role == "admin", workspaces.c.status == "active"
        ).order_by(workspaces.c.name, workspaces.c.id)).mappings().all()

    grouped = {}
    for row in rows:
        workspace = grouped.setdefault(row.id, {"id": row.id, "name": row.name, "applications": []})
        if row.app_id:
            workspace["applications"].append({"id": row.app_id, "name": row.app_name})
    return list(grouped.values())
