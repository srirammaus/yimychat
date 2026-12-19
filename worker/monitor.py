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
from core.models import events, heartbeat, memberships, users, workspaces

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
    try:
        with engine.connect() as conn:
            active = conn.scalar(select(heartbeat.c.last_seen > func.now() - timedelta(minutes=3)))
        return "healthy" if active else "worker heartbeat missing"
    except SQLAlchemyError:
        return "database unavailable"


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    previous = "healthy"
    while True:
        try:
            state = check()
            if state != previous:
                log.warning(state)
                if os.getenv("SMTP_HOST") and os.getenv("KT_ALERT_EMAIL"):
                    email(os.environ["KT_ALERT_EMAIL"], state)
                previous = state
            if os.getenv("SMTP_HOST") and state != "database unavailable":
                dispatch()
        except Exception as exc:
            log.error("Monitor error: %s", type(exc).__name__)
        time.sleep(30)
