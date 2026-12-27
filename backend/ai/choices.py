"""Local menu matches are exact after normalizing case and whitespace."""
import unicodedata


def normalize(value):
    return "".join(unicodedata.normalize("NFKC", value).lower().split())


def phrases(config, option):
    if config.get("matchLabels", True):
        yield option["label"]
    if config.get("matchAliases", True):
        yield from option.get("aliases", [])


def local_choice(config, waiting, reply):
    """Return the displayed number and whether an AI attempt is appropriate."""
    key = normalize(reply)
    if not key or key.isdecimal():
        return (key if key in waiting else None), False
    hits = [number for number, option in waiting.items() if number.isdecimal()
            and any(normalize(word) == key for word in phrases(config, option))]
    if hits:
        return (hits[0] if len(hits) == 1 else None), False
    return None, config.get("aiIntent") is True and len(reply) <= 2000


def recognition_issue(config, ai_allowed):
    if any(type(config.get(key, False)) is not bool for key in ("matchLabels", "matchAliases", "aiIntent")):
        return "Check the choice recognition settings."
    options = config["options"]
    if config.get("aiIntent"):
        if not ai_allowed:
            return "Enable workspace AI access or turn off AI choice recognition."
        if len(options) > 30:
            return "AI choice recognition supports up to 30 options."
    owners = {}
    ids = set()
    for index, item in enumerate(options, 1):
        if (not isinstance(item.get("id"), str) or not item["id"].strip() or item["id"] in ids
                or not isinstance(item.get("label"), str) or not item["label"].strip()):
            return "Give each option a label and a unique ID."
        ids.add(item["id"])
        aliases = item.get("aliases", [])
        if (not isinstance(aliases, list) or len(aliases) > 20
                or any(not isinstance(a, str) or len(a.strip()) > 100 for a in aliases)):
            return "Use up to 20 aliases per option, each up to 100 characters."
        if config.get("aiIntent") and (len(item["label"]) > 150 or "{{" in item["label"]):
            return "For AI recognition, use static option labels up to 150 characters."
        for word in phrases(config, item):
            key = normalize(word)
            if not key:
                continue
            if key.isdecimal() and key != str(index):
                return "Numbers are reserved for the displayed option order."
            if owners.setdefault(key, index) != index:
                return f"Options {owners[key]} and {index} share a label or alias. Use distinct replies."


def choice_candidates(config):
    # Use authored menu text only. Never pass the run's variables or rendered prompt.
    return {item["id"]: dict(name=item["label"], examples=[
        a.strip() for a in item.get("aliases", []) if a.strip()
    ] if config.get("matchAliases", True) else []) for item in config["options"]}
