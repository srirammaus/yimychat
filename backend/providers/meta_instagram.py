"""Meta Unified Login and Instagram messaging. Only the server handles tokens."""
from contextlib import closing
import json
import os
import re
from urllib.parse import urlencode, urlsplit

import httpx
from cryptography.fernet import Fernet
from sqlalchemy import text

from .base import Profile

PROFILE = Profile("instagram", "WORKING", {"text": "native", "choices": "fallback"})
CALLBACK = "/oauth/instagram/callback"
WEBHOOK = "/webhooks/instagram"


def setting(name):
    return os.getenv("META_IG_" + name, "").strip()


def origin():
    value = setting("PUBLIC_URL").rstrip("/")
    try:
        parts = urlsplit(value)
        if parts.scheme == "https" and parts.hostname and not (parts.username or parts.password or parts.fragment or parts.query):
            return value
    except ValueError:
        pass
    return ""


def configured():
    try:
        u = urlsplit(origin())
        Fernet(setting("TOKEN_KEY"))
        return bool(u.scheme == "https" and u.hostname and not (u.username or u.password or u.query or u.fragment)
                    and setting("APP_ID").isdigit() and setting("CONFIG_ID").isdigit()
                    and setting("APP_SECRET") and setting("VERIFY_TOKEN"))
    except ValueError:
        return False


def seal(data):
    return Fernet(setting("TOKEN_KEY")).encrypt(json.dumps(data).encode()).decode()


def unseal(value):
    return json.loads(Fernet(setting("TOKEN_KEY")).decrypt(value.encode()))


def login_url(state):
    return "https://www.facebook.com/dialog/oauth?" + urlencode(dict(
        client_id=setting("APP_ID"), config_id=setting("CONFIG_ID"), response_type="code",
        redirect_uri=origin()+CALLBACK, prompt="login", state=state))


def graph(method, path, token=None, **kwargs):
    version = setting("VERSION") or "v27.0"
    if not re.fullmatch(r"v\d+\.\d+", version):
        raise ValueError("Invalid Meta Graph version")
    headers = {"Authorization": "Bearer "+token} if token else {}
    # Use the transport directly so HTTP client info logs cannot record the OAuth query.
    req = httpx.Request(method, f"https://graph.facebook.com/{version}/{path}",
                        headers=headers, **kwargs)
    req.extensions["timeout"] = httpx.Timeout(10).as_dict()
    with httpx.HTTPTransport() as transport:
        with closing(transport.handle_request(req)) as response:
            response.read()
            return response.status_code, response.json()


def get(path, token=None, **params):
    status, data = graph("GET", path, token, params=params)
    if status != 200 or not isinstance(data, dict) or "error" in data:
        raise ValueError("Meta authorization failed")
    return data


def exchange(code):
    auth = get("oauth/access_token", client_id=setting("APP_ID"),
               client_secret=setting("APP_SECRET"), code=code, redirect_uri=origin()+CALLBACK)
    token = auth["access_token"]
    business = get("me", token, fields="client_business_id")["client_business_id"]
    accounts = []
    params = dict(fields="id,username", limit=100)
    for _ in range(10):
        result = get("me/assigned_instagram_accounts", token, **params)
        for a in result["data"]:
            if str(a["id"]).isdigit():
                accounts.append(dict(id=str(a["id"]), username=a.get("username") or str(a["id"])))
        if not result.get("paging", {}).get("next"):
            break
        params["after"] = result["paging"]["cursors"]["after"]
    return dict(token=token, business=str(business), accounts=accounts,
                app=setting("APP_ID"), config=setting("CONFIG_ID"), lifetime=int(auth.get("expires_in") or 0))


def subscribe(token, account, enable=True):
    status, result = graph("POST" if enable else "DELETE", account+"/subscribed_apps", token,
                           data={"subscribed_fields":"messages"} if enable else None)
    return status == 200 and result.get("success") is True


def ready(row):
    return row.channel == "instagram" and row.status == "WORKING"


def prepare(conn, channel):
    row = conn.execute(text("""SELECT ciphertext FROM meta_ig_tokens WHERE connection_id=:c
        AND (expires_at IS NULL OR expires_at>now())"""), dict(c=channel.id)).first()
    if row and configured():
        details = unseal(row.ciphertext)
        if (details["app"] == setting("APP_ID") and details["account"] == channel.provider_account_id
                and details["connection"] == str(channel.id)):
            return details, "WORKING", details["account"]
    return None, "VERIFY", None


def send(client, recipient, body):
    if len(body.encode("utf-8")) > 1000:
        return "failed", None, "message_too_long"
    try:
        status, result = graph("POST", client["account"]+"/messages", client["token"],
            json={"recipient":{"id":recipient}, "message":{"text":body}})
        if status == 200 and result.get("message_id"):
            return "accepted", str(result["message_id"]), None
        code = result.get("error", {}).get("code")
        if status in (401,403) or code in (190,10,200):
            return "retry", None, "VERIFY"
        if status == 429 or code in (4,17,32,613):
            return "retry", None, "rate_limited"
        if 400 <= status < 500:
            return "failed", None, "meta_rejected"
    except (httpx.HTTPError, ValueError, AttributeError, TypeError):
        pass
    return "review", None, "meta_delivery_unknown"
