"""Experimental Instagrapi text transport. No login at import time."""
import json
import logging
import os
from sqlalchemy import select
from ..base import Profile

PROFILE = Profile("instagram", "WORKING", {"text": "native", "choices": "fallback"})


def configured():
    return bool(os.getenv("INSTAGRAM_SESSION_KEY"))


def ready(row):
    return row.status == PROFILE.ready_status and row.channel == PROFILE.channel


def client_for(settings=None):
    from instagrapi import Client
    client = Client(settings=settings or {})
    client.challenge_code_handler = lambda *_: None
    client.change_password_handler = lambda *_: None
    return client


def login(username, password, code):
    step = "client setup"
    try:
        client = client_for()
        step = "login"
        if not client.login(username, password, verification_code=code):
            raise ValueError("Login incomplete")
        step = "account lookup"
        account = client.account_info()
        step = "account validation"
        if not str(account.pk).isdigit() or account.username.lower() != username.lower():
            raise ValueError("Account mismatch")
        return client, str(account.pk)
    except Exception as exc:
        # Provider error messages and tracebacks can contain authentication data.
        logging.getLogger(__name__).warning("Instagram %s failed (%s)", step, type(exc).__name__)
        raise


def cipher():
    from cryptography.fernet import Fernet
    return Fernet(os.environ["INSTAGRAM_SESSION_KEY"])


def seal(row, client):
    return cipher().encrypt(json.dumps([str(row.workspace_id), str(row.id), client.get_settings()]).encode())


def restore(row, token):
    tenant, cid, settings = json.loads(cipher().decrypt(token))
    if (tenant, cid) != (str(row.workspace_id), str(row.id)):
        raise ValueError("Session mismatch")
    return client_for(settings)


def prepare(conn, row):
    from core.models import instagram_sessions as sessions
    if not configured():
        return None, "DISABLED", None
    token = conn.scalar(select(sessions.c.ciphertext).where(sessions.c.connection_id == row.id))
    try:
        client = restore(row, token)
        account = str(client.account_info().pk)
        if not account.isdigit():
            raise ValueError("Missing account")
        return client, "WORKING", account
    except Exception:
        return None, "VERIFY", None


def send(client, contact, text):
    try:
        result = client.direct_send(text, user_ids=[int(contact)])
        return "accepted", str(result.id), None
    except Exception:
        # Delivery might have succeeded. Never replay an ambiguous send.
        return "review", None, "VERIFY"
