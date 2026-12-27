"""Run from the repository root with python -m worker.worker."""
import logging
import os
from .heartbeat import beat, MAIN
from core.identity import observe, record
from core.channel_access import permitted_connection, allowed

import time
from datetime import timedelta
from uuid import uuid4


from sqlalchemy import text, and_, func, or_, select, tuple_

from core.db import engine, tenant_session
from core.models import connections, conversations, delivery_attempts, jobs, messages, workspaces
from .engine.turns import turn, WAIT
from providers.registry import PROVIDERS, capabilities

RETRIES = (5, 30, 120)
LEASE = timedelta(seconds=60)
log = logging.getLogger("worker")


def claim(transport="waha"):
    now = func.now()
    earlier = jobs.alias("earlier")
    # A retry keeps its original place in this conversation's delivery queue.
    blocked = select(earlier.c.id).where(
        earlier.c.conversation_id == jobs.c.conversation_id,
        earlier.c.status.in_(["pending", "running", "review", "failed"]),
        or_(and_(jobs.c.kind == "send", earlier.c.kind == "send",
                 tuple_(earlier.c.created_at, earlier.c.id) < tuple_(jobs.c.created_at, jobs.c.id)),
            and_(jobs.c.kind != "send", earlier.c.kind.in_(["inbound", "timer", "action_resume"]),
                 tuple_(earlier.c.due_at, earlier.c.id) < tuple_(jobs.c.due_at, jobs.c.id)))
    ).exists()
    with engine.begin() as conn:
        job = conn.execute(select(jobs).join(workspaces, workspaces.c.id == jobs.c.workspace_id)
            .join(conversations, conversations.c.id == jobs.c.conversation_id)
            .join(connections, connections.c.id == conversations.c.connection_id)
            .where(permitted_connection(), connections.c.provider == transport,
                   connections.c.channel == "instagram" if transport=="meta" else True, connections.c.status == "WORKING", connections.c.identity_status == "verified",
                   workspaces.c.status == "active", workspaces.c.storage_route == "shared",
                   jobs.c.kind.in_(["inbound", "timer", "action_resume", "send"]), ~blocked,
                   or_(and_(jobs.c.status == "pending", jobs.c.due_at <= now),
                       and_(jobs.c.status == "running", jobs.c.lease_until <= now)))
            .order_by(jobs.c.due_at, jobs.c.id).limit(1)
            .with_for_update(of=jobs, skip_locked=True)).first()
        if job:
            return conn.execute(jobs.update().where(jobs.c.id == job.id).values(
                status="running", lease_token=uuid4(), lease_until=now + LEASE).returning(jobs)).one()


def owns(conn, job):
    return conn.scalar(select(jobs.c.id).where(jobs.c.id == job.id,
        jobs.c.lease_token == job.lease_token, jobs.c.status == "running").with_for_update())


def finish(conn, job, status="done", error=None, delay=0, attempts=None):
    conn.execute(jobs.update().where(jobs.c.id == job.id, jobs.c.lease_token == job.lease_token)
        .values(status=status, lease_until=None, lease_token=None, last_error=error,
                attempts=job.attempts if attempts is None else attempts,
                due_at=func.clock_timestamp() + timedelta(seconds=delay)))


def current_connection(conn, job):
    return conn.execute(select(connections).join(conversations,
        conversations.c.connection_id == connections.c.id).where(
        conversations.c.id == job.conversation_id).with_for_update(of=connections)).one()


def deliver(job):
    mid = job.payload_json["message_id"]
    with tenant_session(job.workspace_id) as conn:
        channel = current_connection(conn, job)
        if not owns(conn, job):
            return
        row = conn.execute(select(messages.c.payload_json, conversations.c.provider_contact_id,
            connections.c.channel, connections.c.provider, connections.c.endpoint_ref, connections.c.session_name, connections.c.status, connections.c.capabilities_json)
            .select_from(messages).join(conversations, conversations.c.id == messages.c.conversation_id)
            .join(connections, connections.c.id == messages.c.connection_id)
            .where(messages.c.id == mid, messages.c.conversation_id == job.conversation_id,
                   messages.c.direction == "outbound")).one()
        attempt = conn.scalar(select(delivery_attempts.c.id).where(
            delivery_attempts.c.message_id == mid, delivery_attempts.c.finished_at.is_(None)))
        provider = PROVIDERS.get(row.provider)
        if not attempt:
            ttl = int(os.getenv("REPLY_TTL_MINUTES", "1440"))
            window_closed = row.provider == "meta" and not conn.scalar(text("""
                SELECT meta_last_inbound > clock_timestamp() - interval '24 hours' + interval '15 seconds'
                FROM conversations WHERE id=:id"""), dict(id=job.conversation_id))
            if window_closed or job.created_at + timedelta(minutes=ttl) <= conn.scalar(select(func.now())):
                conn.execute(messages.update().where(messages.c.id == mid).values(delivery_state="expired"))
                finish(conn, job, "expired", "too_old")
                record(conn, channel, "REPLY_EXPIRED")
                return
            if provider is None:
                finish(conn, job, "failed", "unknown_provider")
                return
            if channel.status != "WORKING" or not provider.ready(row):
                finish(conn, job, "pending", "disconnected", 15)
                return
            attempt = conn.scalar(delivery_attempts.insert().values(workspace_id=job.workspace_id,
                application_id=job.application_id, message_id=mid, attempt_no=job.attempts + 1,
                started_at=func.now()).returning(delivery_attempts.c.id))
            recover = False
        else:
            recover = True

    if recover:
        outcome, reference, error = "review", None, "expired_attempt"
    elif row.payload_json.get("step", "message") not in capabilities(row)["steps"]:
        outcome, reference, error = "failed", None, "unsupported"
    else:
        with tenant_session(job.workspace_id) as conn:
            channel = current_connection(conn, job)
            if not owns(conn, job):
                return
            if channel.status == "WORKING" and allowed(conn, job.workspace_id, f"{channel.channel}.{channel.provider}"):
                try:
                    if hasattr(provider, "prepare"):
                        client, state, account = provider.prepare(conn, channel)
                        channel = observe(conn, channel, state, account)
                    else:
                        client = None
                        channel = observe(conn, channel, *provider.identity(channel))
                except Exception:
                    channel = observe(conn, channel, "UNAVAILABLE")
            if channel.status != "WORKING" or not allowed(conn, job.workspace_id, f"{channel.channel}.{channel.provider}"):
                conn.execute(delivery_attempts.delete().where(delivery_attempts.c.id == attempt))
                finish(conn, job, "pending", "identity_check", 15)
                return
            if client is None:
                outcome, reference, error = provider.deliver_text(job.workspace_id, row, row.payload_json["text"])
            else:
                outcome, reference, error = provider.send(client, row.provider_contact_id, row.payload_json["text"])
                if error == "VERIFY":
                    observe(conn, channel, "VERIFY")
    with tenant_session(job.workspace_id) as conn:
        if not owns(conn, job):
            return
        if outcome == "retry" and job.attempts >= len(RETRIES):
            outcome = "failed"
        conn.execute(delivery_attempts.update().where(delivery_attempts.c.id == attempt)
            .values(finished_at=func.now(), outcome=outcome, provider_reference=reference, error_code=error))
        conn.execute(messages.update().where(messages.c.id == mid)
            .values(delivery_state=outcome, provider_message_id=reference))
        status = {"accepted": "done", "retry": "pending"}.get(outcome, outcome)
        finish(conn, job, status, error, RETRIES[job.attempts] if outcome == "retry" else 0, job.attempts + 1)


def process_one(transport="waha"):
    job = claim(transport)
    if not job:
        return False
    try:
        if job.kind == "send":
            deliver(job)
        else:
            with tenant_session(job.workspace_id) as conn:
                channel = current_connection(conn, job)
                if owns(conn, job):
                    if channel.status != "WORKING" or not allowed(conn, job.workspace_id, f"{channel.channel}.{channel.provider}"):
                        conn.execute(jobs.update().where(jobs.c.id == job.id).values(
                            status="pending", lease_token=None, lease_until=None))
                        return True
                    if turn(conn, job) is not WAIT:
                        finish(conn, job)
    except Exception as exc:
        log.error("Job %s failed (%s)", job.id, type(exc).__name__)
        with engine.begin() as conn:
            if owns(conn, job):
                if job.kind == "send":
                    # Reclaim any unfinished attempt without repeating the network request.
                    finish(conn, job, "pending", type(exc).__name__, 60)
                else:
                    finish(conn, job, "failed", type(exc).__name__)
    return True


def expire_meta_sessions():
    """Clear abandoned logins and pause expired connections without polling Meta."""
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM meta_ig_login WHERE expires_at<=now()"))
        expired = conn.execute(text("""
            SELECT c.workspace_id, c.id FROM connections c
            JOIN workspaces w ON w.id=c.workspace_id
            LEFT JOIN meta_ig_tokens t ON t.connection_id=c.id
            WHERE c.channel='instagram' AND c.provider='meta' AND c.status='WORKING'
              AND w.status='active' AND w.storage_route='shared'
              AND (t.connection_id IS NULL OR t.expires_at<=now())
        """)).all()
    for item in expired:
        with tenant_session(item.workspace_id) as conn:
            row = conn.execute(select(connections).where(connections.c.id == item.id,
                connections.c.status == "WORKING").with_for_update(skip_locked=True)).first()
            # A reconnect may have installed a fresh token since the first query.
            if row and not conn.scalar(text("""SELECT 1 FROM meta_ig_tokens WHERE connection_id=:id
                    AND (expires_at IS NULL OR expires_at>now())"""), dict(id=item.id)):
                observe(conn, row, "VERIFY")


def health():
    with engine.connect() as conn:
        rows = conn.execute(select(connections).join(workspaces, workspaces.c.id == connections.c.workspace_id)
            .where(workspaces.c.status == "active", permitted_connection(), connections.c.provider == "waha")).all()
    for item in rows:
        with tenant_session(item.workspace_id) as conn:
            row = conn.execute(select(connections).where(connections.c.id == item.id)
                .with_for_update(skip_locked=True)).first()
            if not row or row.status in ("ARCHIVED", "RELEASED", "DISCONNECTED"):
                continue
            try:
                result = PROVIDERS[row.provider].identity(row)
            except Exception:
                result = "UNAVAILABLE", None
            observe(conn, row, *result)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    next_check = 0
    while True:
        try:
            if time.monotonic() >= next_check:
                next_check = time.monotonic() + 60
                beat(MAIN)
                try:
                    expire_meta_sessions()
                except Exception as exc:
                    log.error("Meta session cleanup failed (%s)", type(exc).__name__)
                health()
            official = process_one("meta")
            if not process_one() and not official:
                time.sleep(1)
        except Exception as exc:
            log.error("Worker unavailable (%s)", type(exc).__name__)
            time.sleep(5)




