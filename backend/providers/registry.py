"""Only registered transports can advertise automation options."""
from . import waha, instagram, meta_instagram

PROVIDERS = {"waha": waha, "instagrapi": instagram, "meta": meta_instagram}


def capabilities(connection):
    adapter = PROVIDERS.get(connection.provider)
    if not adapter or connection.channel != adapter.PROFILE.channel:
        return dict(steps=[], content={}, choices="unavailable", connected=False)
    profile = adapter.PROFILE
    modes = profile.resolve(connection.capabilities_json)
    steps = ["condition", "delay", "end"]
    if connection.provider in ("waha", "instagrapi", "meta"):
        steps.extend(["action", "background", "fork", "join"])
    choices = "unavailable"
    content = {}
    if modes.get("text") == "native":
        content["text"] = "native"
        steps.extend(["message", "ask"])
        # The current runtime renders numbered choices as text.
        if modes.get("choices") == "fallback":
            choices = "fallback"
            steps.append("choices")
    return dict(steps=steps, content=content, choices=choices,
                connected=connection.status == profile.ready_status)


def describe(connection):
    return {**dict(connection), **capabilities(connection)}
