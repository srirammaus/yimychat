"""Experimental Instagrapi text transport. No login at import time."""
import json
import os
from sqlalchemy import select
from ..base import Profile

PROFILE = Profile("instagram", "WORKING", {"text": "native", "choices": "fallback"})


def enabled(app_id):
    return bool(os.getenv("INSTAGRAM_SESSION_KEY")) and str(app_id) in {
        item.strip() for item in os.getenv("INSTAGRAPI_APP_IDS", "").split(",")}


def ready(row):
    return row.status == PROFILE.ready_status and row.channel == PROFILE.channel


def client_for(settings=None):
    from instagrapi import Client
    client = Client(settings=settings or {})
    client.challenge_code_handler = lambda *_: None
    client.change_password_handler = lambda *_: None
    return client


def login(username, password, code):
    client = client_for()
    if not client.login(username, password, verification_code=code):
        raise ValueError("Login incomplete")
    account = client.account_info()
    if not str(account.pk).isdigit() or account.username.lower() != username.lower():
        raise ValueError("Account mismatch")
    return client, str(account.pk)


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
    if not enabled(row.application_id):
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
