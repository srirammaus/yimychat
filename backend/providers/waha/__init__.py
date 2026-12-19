import base64
from contextlib import contextmanager
from contextvars import ContextVar
from .. import containers
from .capabilities import PROFILE
import hmac
import os

import httpx
from fastapi import HTTPException

BASE = os.getenv("WAHA_URL", "http://127.0.0.1:3015")


def call(method, path, body=None):
    url, key = target()
    if not key:
        raise HTTPException(503, "WAHA API key missing")
    try:
        response = httpx.request(method, url + path, json=body,
            headers={"X-Api-Key": key}, timeout=15)
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        if path == "/api/sendText":
            raise HTTPException(502, f"WAHA rejected the test message (HTTP {exc.response.status_code}). Check the recipient and session.") from None
        raise HTTPException(503, "WAHA unavailable. Check the service and retry.") from None
    except httpx.HTTPError:
        if path == "/api/sendText":
            raise HTTPException(502, "Send result unknown. Check WhatsApp before retrying.") from None
        raise HTTPException(503, "WAHA unavailable. Check the service and retry.") from None
    if path.endswith("/auth/qr"):
        return "data:image/png;base64," + base64.b64encode(response.content).decode()
    return response.json() if response.content else {}


def secret(tenant, cid):
    key = os.getenv("WAHA_WEBHOOK_SECRET")
    if not key:
        raise HTTPException(503, "Missing webhook configuration")
    return hmac.digest(key.encode(), f"{tenant}/{cid}".encode(), "sha256").hex()


def webhook(tenant, cid):
    base = os.getenv("WAHA_CALLBACK", "http://host.docker.internal:8000")
    hook = {"url": f"{base}/webhooks/waha/{tenant}/{cid}", "events": ["message"],
            "customHeaders": [{"name": "X-Yimy-Token", "value": secret(tenant, cid)}]}
    return hook


def pair(tenant, cid, name):
    hook = webhook(tenant, cid)
    existing = next((item for item in call("GET", "/api/sessions?all=true") if item["name"] == name), None)
    if existing is None:
        call("POST", "/api/sessions", {"name": name, "start": True, "config": {"webhooks": [hook]}})
    else:
        details = call("GET", f"/api/sessions/{name}")
        hooks = (details.get("config") or {}).get("webhooks") or []
        if not any(item.get("url") == hook["url"] for item in hooks):
            raise HTTPException(409, "WAHA session already belongs to another connection")
        if details.get("status") == "FAILED":
            call("POST", f"/api/sessions/{name}/restart")
        elif details.get("status") == "STOPPED":
            call("POST", f"/api/sessions/{name}/start")


def account_id(details):
    raw = (details.get("me") or {}).get("id") or ""
    number = raw.split("@")[0].split(":")[0]
    if raw.endswith(("@c.us", "@s.whatsapp.net")) and number.isdigit():
        return number
    return None


def inspect_session(name):
    details = call("GET", f"/api/sessions/{name}")
    return details["status"], account_id(details)

_destination = ContextVar("waha_destination", default=None)


def target():
    return _destination.get() or (BASE, os.getenv("WAHA_API_KEY"))


@contextmanager
def route(tenant, ref, url=None):
    if ref == BASE:
        destination = BASE, os.getenv("WAHA_API_KEY")
    elif ref == f"docker:{tenant}":
        destination = url or containers.endpoint(tenant), containers.key(tenant)
    else:
        raise HTTPException(409, "Unknown WAHA allocation")
    token = _destination.set(destination)
    try:
        yield
    finally:
        _destination.reset(token)


def ready(row):
    return row.status == "WORKING" and bool(os.getenv("WAHA_API_KEY"))


def identity(row):
    with route(row.workspace_id, row.endpoint_ref):
        return inspect_session(row.session_name)


def deliver_text(tenant, row, text):
    with route(tenant, row.endpoint_ref):
        return send(row.session_name, row.provider_contact_id, text)

def send(channel, chat, text):
    try:
        response = httpx.post(target()[0] + "/api/sendText",
            headers={"X-Api-Key": target()[1]}, timeout=10,
            json={"session": channel, "chatId": chat, "text": text})
    except (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout):
        return "retry", None, "connect"
    except httpx.HTTPError:
        return "review", None, "unknown"
    if response.status_code == 429:
        return "retry", None, "rate_limit"
    if not response.is_success:
        return ("review" if response.status_code >= 500 or response.status_code == 408 else "failed",
                None, str(response.status_code))
    try:
        reference = response.json().get("id")
    except (ValueError, AttributeError):
        reference = None
    return "accepted", str(reference) if reference else None, None





