"""Serialize account changes and pause or resume conversation timers."""
from uuid import uuid4
from sqlalchemy import func, select
from .models import connections, conversations, events, jobs, runs


def record(conn, row, status, actor=None):
    conn.execute(events.insert().values(id=uuid4(), workspace_id=row.workspace_id,
        connection_id=row.id, status=status, actor_id=actor))


def cancel_actions(conn, cid):
    """Retire work for a replaced identity, including closed runs with queued background calls."""
    from .models import action_groups as groups, action_calls as calls
    from sqlalchemy import case
    chats = select(conversations.c.id).where(conversations.c.connection_id == cid)
    ids = select(runs.c.id).where(runs.c.conversation_id.in_(chats))
    now = func.clock_timestamp()
    pending = conn.scalars(groups.update().where(groups.c.run_id.in_(ids), groups.c.outcome.is_(None))
        .values(outcome="cancelled", finished_at=now, resumed_at=now).returning(groups.c.id)).all()
    uncertain = (calls.c.status == "running") & (calls.c.definition["readOnly"].astext == "false")
    if pending:
        conn.execute(calls.update().where(calls.c.group_id.in_(pending), calls.c.status.in_(["pending", "running"]))
            .values(status=case((uncertain, "review"), else_="cancelled"), finished_at=now, lease_token=None))
    conn.execute(groups.update().where(groups.c.run_id.in_(ids), groups.c.wait_node.is_not(None),
        groups.c.resumed_at.is_(None)).values(resumed_at=now))
    conn.execute(runs.update().where(runs.c.conversation_id.in_(chats), runs.c.status == "waiting_action")
        .values(status="cancelled", ended_at=now))
    conn.execute(jobs.update().where(jobs.c.conversation_id.in_(chats),jobs.c.kind == "action_resume",
        jobs.c.status.in_(["running","pending"])).values(status="done",lease_token=None,lease_until=None))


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
            cancel_actions(conn, row.id)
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
