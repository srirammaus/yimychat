"""Shared transport for saved dashboard operations and read-only admin tests."""
import ipaddress
import json
import math
import re
import socket
import time
from contextlib import closing
from urllib.parse import urlsplit

import httpx
from sqlalchemy import text
from ai.registry import vault


def endpoint(url):
    parts = urlsplit(url)
    if (parts.scheme != "https" or not parts.hostname or parts.port not in (None, 443)
            or parts.netloc.lower() not in (parts.hostname, parts.hostname + ":443")
            or not re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,63}", parts.hostname)
            or parts.hostname.endswith((".localhost", ".internal", ".local"))
            or any(c in url for c in "?#\\") or not url.isascii()
            or any(ord(c) <= 32 or ord(c) == 127 for c in url)):
        raise ValueError("Use a public HTTPS URL without a query or credentials.")
    return parts.hostname


def address(host):
    ips = [ipaddress.ip_address(r[4][0]) for r in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)]
    if not ips or any(not ip.is_global or ip.is_multicast or ip.is_reserved
                      or (ip.version == 6 and ip.is_site_local) for ip in ips):
        raise ValueError("Public addresses only")
    return str(min(ips, key=lambda ip: ip.version))


def encrypt(rid, value):
    box = vault()
    if not box or not re.fullmatch(r"[\x21-\x7e]{1,4096}", value):
        raise ValueError("Check the encryption key and bearer token.")
    return box.encrypt(json.dumps([str(rid), value]).encode()).decode()


def filtered(outputs, result):
    types = {"string": (str,), "number": (int, float), "boolean": (bool,)}
    for key, kind in outputs.items():
        if type(result[key]) not in types[kind] or (kind == "number" and not math.isfinite(result[key])):
            raise ValueError("Unexpected result")
    return {key:result[key] for key in outputs}


def read_response(response, deadline):
    if response.status_code in (400, 409, 422):
        return "business_error", {}, "rejected"
    if response.status_code == 429 or response.status_code >= 500:
        delay = response.headers.get("Retry-After", "0")
        return "retry", {}, int(delay) if delay.isdigit() and len(delay) < 6 else 86400
    response.raise_for_status()
    return "success", read_json(response, deadline), None


def read_json(response, deadline):
    body = bytearray()
    for chunk in response.iter_bytes():
        if time.monotonic() > deadline or len(body)+len(chunk) > 65536:
            raise ValueError("Oversized response")
        body.extend(chunk)
    return json.loads(body)


def redact(value, token):
    if isinstance(value, dict):
        return {key.replace(token, "[hidden]"): "[hidden]" if re.search(
            "authorization|cookie|token|secret|password|api[-_]?key", key, re.I)
            else redact(item, token) for key, item in value.items()}
    if isinstance(value, list):
        return [redact(item, token) for item in value]
    if isinstance(value, str):
        return value.replace(token, "[hidden]")
    if isinstance(value, float) and not math.isfinite(value):
        return None
    return value


def invoke(db_engine, app_id, spec, data, operation, seconds, preview=None):
    rid = spec["registryId"]
    with db_engine.connect() as db:
        row = db.execute(text("""SELECT encrypted_token, spec, action_key FROM business_action_registry
            WHERE application_id=:app AND id=:id AND enabled"""),dict(app=app_id,id=rid)).first()
    if not row or row.action_key != spec["key"] or any(spec.get(k) != v for k,v in row.spec.items()):
        return "technical_error", {}, "configuration_changed"
    if set(data) != set(row.spec["inputs"]):
        return "business_error", {}, "invalid_input"
    box = vault()
    if not box:
        return "technical_error", {}, "configuration_unavailable"
    bound, token = json.loads(box.decrypt(row.encrypted_token.encode()))
    if bound != rid:
        return "technical_error", {}, "configuration_changed"
    host = endpoint(spec["ref"])
    deadline = time.monotonic() + min(seconds, 20)
    # Connect to the checked address, retaining the original HTTPS identity.
    url = httpx.URL(spec["ref"]).copy_with(host=address(host))
    remaining = deadline-time.monotonic()
    if remaining <= 0:
        return "timeout", {}, "timeout"
    headers = {"Host":host, "Authorization":"Bearer "+token, "Idempotency-Key":str(operation)}
    read = spec["readOnly"]
    request = httpx.Request("GET" if read else "POST", url, headers=headers,
        **({"params":data} if read else {"json":data}))
    request.extensions.update(sni_hostname=host, timeout=httpx.Timeout(min(remaining, 10)).as_dict())
    # No redirect following, proxies or HTTP client access logs with customer data.
    with httpx.HTTPTransport(trust_env=False) as transport:
        with closing(transport.handle_request(request)) as response:
            response.request = request
            if preview is not None:
                preview["status"] = response.status_code
                result = read_json(response, deadline)
                preview["response"] = redact(result, token)
                response.raise_for_status()
                outcome, error = "success", None
            else:
                outcome, result, error = read_response(response, deadline)
    if outcome == "success":
        result = filtered(spec["outputs"], result)
        if any(isinstance(value, str) and token in value for value in result.values()):
            return "technical_error", {}, "invalid_response"
    return outcome, result, error
