"""Run from the repository root with python -m worker.actions."""
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from datetime import timedelta
import logging
import time
from uuid import uuid4

from sqlalchemy import and_, func, or_, select

from core.actions import catalog
from core.channel_access import allowed
from core.db import engine, tenant_session
from core.models import (action_calls as calls, action_groups as groups, connections,
                         conversations, runs, workspaces)
from .engine.actions import execute
from .engine.joins import settle
from .heartbeat import ACTIONS, beat


def due(now):
    return or_(and_(calls.c.status == "pending", calls.c.due_at <= now),
               and_(calls.c.status == "running", calls.c.lease_until <= now))


def lock_group(db, gid):
    return db.execute(select(groups).where(groups.c.id == gid).with_for_update()).one()


def finalize(db, group, call, outcome, result, error, now):
    safe = call.definition["readOnly"] or call.definition["idempotent"]
    if outcome == "retry":
        delay = max(2 ** call.attempts, error or 0)
        if safe and call.attempts < 3 and (group.deadline - now).total_seconds() > delay:
            db.execute(calls.update().where(calls.c.id == call.id).values(status="pending",
                lease_token=None, lease_until=None, due_at=now + timedelta(seconds=delay)))
            return
        outcome, error = ("technical_error" if safe else "review"), "unknown_result"
    db.execute(calls.update().where(calls.c.id == call.id).values(status=outcome, finished_at=now,
        error_code=error, result_json=result, lease_token=None, lease_until=None))
    settle(db, group, now)


def expire():
    with engine.begin() as db:
        group = db.execute(select(groups).where(groups.c.outcome.is_(None),
            groups.c.deadline <= func.clock_timestamp()).order_by(groups.c.deadline)
            .limit(1).with_for_update(skip_locked=True)).first()
        if group:
            settle(db, group, db.scalar(select(func.clock_timestamp())))
            return True
    return False


def claim():
    with engine.connect() as db:
        candidates = db.execute(select(calls.c.workspace_id, calls.c.group_id, calls.c.id)
            .join(groups, calls.c.group_id == groups.c.id)
            .join(workspaces, calls.c.workspace_id == workspaces.c.id)
            .where(groups.c.outcome.is_(None), workspaces.c.status == "active",
                   workspaces.c.storage_route == "shared", due(func.now()))
            .order_by(calls.c.due_at, calls.c.id).limit(32)).all()
    for tenant, gid, cid in candidates:
        with tenant_session(tenant) as db:
            # Serialize the per-workspace concurrency check, then release before I/O.
            db.execute(select(func.pg_advisory_xact_lock(func.hashtext("actions:" + str(tenant)))))
            group = lock_group(db, gid)
            now = db.scalar(select(func.clock_timestamp()))
            if group.outcome or group.deadline <= now:
                continue
            call = db.execute(select(calls).where(calls.c.id == cid, due(now)).with_for_update()).first()
            if not call:
                continue
            link = db.execute(select(connections, conversations.c.owner_mode, runs.c.ended_at,
                runs.c.revision, runs.c.status.label("run_status")).select_from(runs)
                .join(conversations, conversations.c.id == runs.c.conversation_id)
                .join(connections, connections.c.id == conversations.c.connection_id)
                .where(runs.c.id == group.run_id)).one()
            if (link.status in ("ARCHIVED", "MISMATCH") or link.owner_mode != "bot"
                    or link.provider_account_id != group.account or link.run_status == "cancelled"
                    or (group.wait_node and (link.ended_at or link.revision != group.revision))
                    or not allowed(db, tenant, f"{link.channel}.{link.provider}")):
                settle(db, group, now, cancel=True)
                continue
            if call.status == "running" and not (call.definition["readOnly"] or call.definition["idempotent"]):
                finalize(db, group, call, "review", {}, "expired_lease", now)
                continue
            if link.status != "WORKING" or link.identity_status != "verified":
                db.execute(calls.update().where(calls.c.id == cid).values(status="pending",
                    lease_token=None, lease_until=None, due_at=now + timedelta(seconds=3)))
                continue
            spec = call.definition
            if catalog(db, group.application_id).get(spec["key"]) != spec:
                finalize(db, group, call, "technical_error", {}, "configuration_changed", now)
                continue
            if db.scalar(select(func.count()).select_from(calls).where(calls.c.status == "running",
                    calls.c.workspace_id == tenant, calls.c.lease_until > now)) >= 4:
                db.execute(calls.update().where(calls.c.id == cid).values(status="pending",
                    lease_token=None, lease_until=None, due_at=now + timedelta(milliseconds=250)))
                continue
            leased = db.execute(calls.update().where(calls.c.id == cid).values(status="running",
                attempts=call.attempts + 1, lease_token=uuid4(), lease_until=min(group.deadline, now + timedelta(seconds=30)))
                .returning(calls)).one()
            return leased, (group.deadline - now).total_seconds()


def process_one():
    if expire():
        return True
    item = claim()
    if not item:
        return False
    call, seconds = item
    try:
        result = execute(call, seconds)
    except Exception:
        result = ("retry", {}, 0)
    with engine.begin() as db:
        group = lock_group(db, call.group_id)
        now = db.scalar(select(func.clock_timestamp()))
        if group.outcome or not db.scalar(select(calls.c.id).where(calls.c.id == call.id,
                calls.c.lease_token == call.lease_token, calls.c.status == "running")):
            return True
        if now >= group.deadline:
            settle(db, group, now)
        else:
            finalize(db, group, call, *result, now)
    return True


def loop(stop):
    while not stop.is_set():
        try:
            if not process_one():
                stop.wait(1)
        except Exception as exc:
            logging.error("Action worker error (%s)", type(exc).__name__)
            stop.wait(3)


def main():
    stop = Event()
    with ThreadPoolExecutor(max_workers=6) as pool:
        for _ in range(6):
            pool.submit(loop, stop)
        next_beat = 0
        try:
            while True:
                try:
                    if time.monotonic() >= next_beat:
                        beat(ACTIONS)
                        next_beat = time.monotonic() + 30
                    while expire():
                        pass
                except Exception as exc:
                    logging.error("Action heartbeat failed (%s)", type(exc).__name__)
                time.sleep(1)
        except KeyboardInterrupt:
            stop.set()


if __name__ == "__main__":
    main()
