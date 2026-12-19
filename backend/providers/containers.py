"""Local Docker Desktop WAHA Core provisioning. All names derive from tenant UUIDs."""
import hmac
import os
import subprocess
import time
from uuid import UUID

from fastapi import HTTPException


def docker(*args, env=None):
    try:
        result = subprocess.run(["docker", *args], capture_output=True, text=True,
                                timeout=45, env=env, check=True)
        return result.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        raise HTTPException(503, "WAHA container operation failed. Check Docker Desktop and retry.") from None


def name(tenant):
    return "yimy-waha-" + UUID(str(tenant)).hex


def key(tenant):
    root = os.getenv("WAHA_API_KEY")
    if not root:
        raise HTTPException(503, "Missing WAHA key")
    return hmac.digest(root.encode(), name(tenant).encode(), "sha256").hex()


def inspect_container(tenant):
    target = name(tenant)
    return docker("ps", "-a", "--filter", f"name=^/{target}$", "--filter",
                  f"label=yimy.tenant={tenant}", "--format", "{{.ID}}")


def endpoint(tenant):
    container = inspect_container(tenant)
    if not container:
        raise HTTPException(503, "Session released. Connect WhatsApp again.")
    port = docker("port", container, "3000/tcp").removeprefix("127.0.0.1:")
    if not port.isdigit():
        raise HTTPException(503, "WAHA is starting")
    return "http://127.0.0.1:" + port


def ensure(tenant, restart=False):
    target = name(tenant)
    container = inspect_container(tenant)
    if container:
        docker("restart" if restart else "start", container)
    else:
        docker("run", "-d", "--name", target, "--label", f"yimy.tenant={tenant}",
               "--restart", "unless-stopped", "--publish", "127.0.0.1::3000",
               "--volume", f"{target}-sessions:/app/.sessions",
               "--env", "WHATSAPP_DEFAULT_ENGINE=GOWS", "--env", "WAHA_API_KEY", "--env", "WAHA_DASHBOARD_ENABLED=false",
               "--env", "WHATSAPP_SWAGGER_ENABLED=false",
               os.getenv("WAHA_IMAGE", "devlikeapro/waha:latest"),
               env={**os.environ, "WAHA_API_KEY": key(tenant)})
    return endpoint(tenant)


def release(tenant):
    container = inspect_container(tenant)
    if container:
        docker("rm", "-f", container)

