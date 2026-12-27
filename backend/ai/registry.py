import hashlib
import os
import re
from urllib.parse import urlsplit
from cryptography.fernet import Fernet, InvalidToken
from pathlib import Path

from dotenv import dotenv_values

# Never inject unrelated variables into the process from a provider key file.
_LOCAL_KEYS = dotenv_values(Path(__file__).resolve().parents[1] / ".env.ai.local", interpolate=False)

PRESETS = {
    "nvidia": dict(label="NVIDIA", url="https://integrate.api.nvidia.com/v1",
                   model="nvidia/nemotron-3.5-super-vl-120b-a12b", credential="NVIDIA_API_KEY"),
    "compatible": dict(label="Custom (OpenAI-compatible)", url="", model="", credential=None),
    "openai": dict(label="OpenAI", url="https://api.openai.com/v1", model="", credential="OPENAI_API_KEY"),
}


def vault():
    try:
        return Fernet(os.getenv("AI_MASTER_ENCRYPTION_KEY", ""))
    except (ValueError, TypeError):
        return None


def endpoint(provider, url):
    preset = PRESETS[provider]["url"]
    url = (url or preset).rstrip("/")
    if preset:
        if url != preset:
            raise ValueError()
        return preset
    if not re.fullmatch(r"https://(?:[a-zA-Z0-9-]+[.])+[a-zA-Z]{2,63}(?:/[a-zA-Z0-9_~.-]+)*", url):
        raise ValueError()
    parts = urlsplit(url)
    if any(part in (".", "..") for part in parts.path.split("/")) or parts.hostname.endswith((".local",".internal",".localhost")):
        raise ValueError()
    return "https://" + parts.hostname + parts.path


def secret(spec):
    if spec.get("encrypted_key"):
        box = vault()
        if not box:
            return ""
        try:
            return box.decrypt(spec["encrypted_key"].encode()).decode()
        except (InvalidToken, ValueError):
            return ""
    if spec["provider"] == "compatible":
        return ""
    prefix = PRESETS[spec["provider"]]["credential"]
    name = spec["credential"]
    if name != prefix and not name.startswith(prefix + "_"):
        return ""
    return (os.getenv(name, _LOCAL_KEYS.get(name)) or "").strip()


def fingerprint(spec):
    key = secret(spec)
    return hashlib.sha256(key.encode()).hexdigest() if key else None


def ready(spec):
    return bool(spec["test_status"] == "passed" and spec["fingerprint"]
                and spec["fingerprint"] == fingerprint(spec))

