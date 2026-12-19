"""Serialize account changes and pause or resume conversation timers."""
from uuid import uuid4
from sqlalchemy import func, select
from .models import connections, conversations, events, jobs, runs


def record(conn, row, status, actor=None):
    conn.execute(events.insert().values(id=uuid4(), workspace_id=row.workspace_id,
        connection_id=row.id, status=status, actor_id=actor))


def observe(conn, row, status, account=None, actor=None, confirm=False):
    now = conn.scalar(select(func.clock_timestamp()))
    bound = row.provider_account_id
    identity = row.identity_status
    changes = {"checked_at": now}
    if status == "WORKING":
        if not account:
            status = "UNVERIFIED"
        elif bound and account != bound:
            status, identity = "MISMATCH", "mismatch"
        elif not bound and identity == "legacy" and not confirm:
            status = "VERIFY"
        else:
            identity = "verified"
            changes.update(provider_account_id=account, display_phone="+" + account if row.channel == "whatsapp" else None, verified_at=now)
    if status != "WORKING":
        changes["disconnected_at"] = row.disconnected_at or now
    elif row.disconnected_at:
        paused = now - row.disconnected_at
        chats = select(conversations.c.id).where(conversations.c.connection_id == row.id)
        conn.execute(runs.update().where(runs.c.conversation_id.in_(chats), runs.c.ended_at.is_(None),
            runs.c.waiting_until.is_not(None)).values(waiting_until=runs.c.waiting_until + paused))
        conn.execute(jobs.update().where(jobs.c.conversation_id.in_(chats), jobs.c.kind == "timer",
            jobs.c.status.in_(["pending", "running"])).values(due_at=jobs.c.due_at + paused,
            status="pending", lease_token=None, lease_until=None))
        changes["disconnected_at"] = None
    changes.update(status=status, identity_status=identity, detected_account_id=account)
    if status != row.status or account != row.detected_account_id:
        record(conn, row, status, actor)
    return conn.execute(connections.update().where(connections.c.id == row.id)
        .values(**changes).returning(connections)).one()
