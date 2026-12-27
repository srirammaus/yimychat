"""Dedicated Instagram inbox and queue process, run with python -m worker.instagram."""
import logging
import time
from datetime import timezone, timedelta
from sqlalchemy import select, func
from core.db import engine, tenant_session
from .heartbeat import beat, INSTAGRAM
from core.models import connections, instagram_sessions as sessions, workspaces, messages
from core.identity import observe
from core.inbound import enqueue
from core.channel_access import permitted_connection
from providers import instagram
from .worker import process_one


def sync(tenant, cid):
    with tenant_session(tenant) as conn:
        row = conn.execute(select(connections).where(connections.c.id == cid,
            permitted_connection(), connections.c.provider == "instagrapi", connections.c.status == "WORKING")
            .with_for_update(skip_locked=True)).first()
        if not row:
            return
        # Check under the connection lock so overlapping workers share the same cooldown.
        since, last = conn.execute(select(sessions.c.connected_at, sessions.c.last_sync_at)
                                   .where(sessions.c.connection_id == cid)).one_or_none() or (None, None)
        if last:
            now = conn.scalar(select(func.clock_timestamp()))
            recent = conn.scalar(select(messages.c.id).where(messages.c.connection_id == cid,
                messages.c.created_at >= now - timedelta(minutes=10)).limit(1))
            if now - last < timedelta(seconds=60 if recent else 180):
                return
        client, state, account = instagram.prepare(conn, row)
        row = observe(conn, row, state, account)
        if row.status != "WORKING":
            return
        try:
            threads = client.direct_threads(amount=20, thread_message_limit=20)
        except Exception:
            observe(conn, row, "VERIFY")
            return
        for thread in threads:
            if not thread.canonical or thread.pending or len(thread.users) != 1:
                continue
            peer = str(thread.users[0].pk)
            if not peer.isdigit() or peer == account:
                continue
            for item in sorted(thread.messages, key=lambda m: m.timestamp):
                stamp = item.timestamp
                if stamp.tzinfo is None:
                    stamp = stamp.astimezone(timezone.utc)
                if (stamp >= since and item.item_type == "text" and item.text and item.id
                        and not item.is_sent_by_viewer and str(item.user_id) == peer):
                    enqueue(conn, row, peer, str(item.id), item.text)
        conn.execute(sessions.update().where(sessions.c.connection_id == cid)
            .values(last_sync_at=func.clock_timestamp(), ciphertext=instagram.seal(row, client)))


def poll():
    with engine.connect() as conn:
        rows = conn.execute(select(connections.c.workspace_id, connections.c.id)
            .join(workspaces, connections.c.workspace_id == workspaces.c.id)
            .where(workspaces.c.status == "active", permitted_connection(), connections.c.provider == "instagrapi",
                   connections.c.status == "WORKING")).all()
    for tenant, cid in rows:
        try:
            sync(tenant, cid)
        except Exception as exc:
            logging.error("Instagram sync failed for %s (%s)", cid, type(exc).__name__)


if __name__ == "__main__":
    next_poll = 0
    while True:
        try:
            if time.monotonic() >= next_poll:
                beat(INSTAGRAM)
                poll()
                next_poll = time.monotonic() + 60
            if not process_one("instagrapi"):
                time.sleep(1)
        except Exception as exc:
            logging.error("Instagram worker unavailable (%s)", type(exc).__name__)
            time.sleep(5)
