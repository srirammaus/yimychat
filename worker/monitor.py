"""Independent notification dispatcher. Run with python -m worker.monitor."""
import logging
import os
import smtplib
import ssl
import time
from datetime import timedelta
from email.message import EmailMessage

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from core.db import engine
from .heartbeat import MAIN, INSTAGRAM, ACTIONS, INTENT
from core.models import action_calls, action_groups, business_actions
from core.models import channel_defaults, events, heartbeat, memberships, users, workspaces

log = logging.getLogger("monitor")


def email(recipient, body):
    message = EmailMessage()
    message["From"] = os.environ["SMTP_FROM"]
    message["To"] = recipient
    message["Subject"] = "YimyChat service alert"
    message.set_content(body)
    with smtplib.SMTP(os.environ["SMTP_HOST"], int(os.getenv("SMTP_PORT", "587")), timeout=10) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        if os.getenv("SMTP_USER"):
            smtp.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
        smtp.send_message(message)


def dispatch():
    with engine.begin() as conn:
        rows = conn.execute(select(events, workspaces.c.name).join(workspaces,
            events.c.workspace_id == workspaces.c.id).where(events.c.emailed_at.is_(None))
            .order_by(events.c.created_at).limit(20).with_for_update(of=events, skip_locked=True)).all()
        for event in rows:
            if event.status in ("UNAVAILABLE", "FAILED", "DISCONNECTED", "MISMATCH", "VERIFY",
                                "WORKING", "SCAN_QR_CODE", "UNVERIFIED", "REPLY_EXPIRED", "RELEASED"):
                recipients = set(conn.scalars(select(users.c.subject).join(memberships).where(
                    memberships.c.workspace_id == event.workspace_id, memberships.c.role == "admin",
                    memberships.c.active, users.c.status == "active", users.c.issuer == "password")))
                if event.status in ("UNAVAILABLE", "FAILED") and os.getenv("KT_ALERT_EMAIL"):
                    recipients.add(os.environ["KT_ALERT_EMAIL"])
                for recipient in recipients:
                    email(recipient, f"{event.name}: {event.status} at {event.created_at}. Open Channels & Connections.")
            conn.execute(events.update().where(events.c.id == event.id).values(emailed_at=func.now()))


def check():
    expected = {MAIN: "Main worker"}

    try:
        with engine.connect() as conn:
            from core.channel_access import policies
            policy = policies(workspaces.c.id).where(
                channel_defaults.c.key == "instagram.instagrapi"
            ).correlate(workspaces).lateral()
            if os.getenv("INSTAGRAM_SESSION_KEY") and conn.scalar(select(workspaces.c.id)
                    .join_from(workspaces, policy, policy.c.enabled).where(workspaces.c.status == "active").limit(1)):
                expected[INSTAGRAM] = "Instagram worker"
            if conn.scalar(select(business_actions.c.id).where(business_actions.c.enabled).limit(1)):
                expected[ACTIONS] = "Action worker"
            from sqlalchemy import text
            if conn.scalar(text("SELECT 1 FROM ai_bindings WHERE feature='intent' AND version_id IS NOT NULL")):
                expected[INTENT] = "Intent worker"
            warnings = set()
            if conn.scalar(select(action_groups.c.id).where(action_groups.c.outcome.is_(None),
                    action_groups.c.deadline < func.now() - timedelta(seconds=30)).limit(1)):
                warnings.add("Overdue business actions")
            if conn.scalar(select(action_calls.c.id).where(action_calls.c.status == "review").limit(1)):
                warnings.add("Business actions needing review")
            active = set(conn.scalars(select(heartbeat.c.id).where(
                heartbeat.c.last_seen > func.now() - timedelta(minutes=3))))
        return warnings | {name for key, name in expected.items() if key not in active}
    except SQLAlchemyError:
        return {"Database"}


def notify(previous):
    missing = check()
    # A database outage hides worker state. Preserve prior alerts until readable.
    if "Database" in missing:
        missing |= previous
    changes = []
    for name in sorted(missing - previous):
        changes.append(name + (" unavailable" if name == "Database" else " heartbeat missing" if name.endswith("worker") else ""))
    for name in sorted(previous - missing):
        changes.append(name + " recovered")
    if changes:
        body = "\n".join(changes)
        log.warning("%s", body)
        if os.getenv("SMTP_HOST") and os.getenv("KT_ALERT_EMAIL"):
            email(os.environ["KT_ALERT_EMAIL"], body)
    return missing


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    previous = set()
    while True:
        try:
            previous = notify(previous)
            if os.getenv("SMTP_HOST") and "Database" not in previous:
                dispatch()
        except Exception as exc:
            log.error("Monitor error: %s", type(exc).__name__)
        time.sleep(30)
